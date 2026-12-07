/**
 * Tests plafond de requêtes sur /api/form/:slug/submit
 * La sauvegarde automatique emprunte la même route que l'envoi final : elle ne
 * doit pas épuiser le quota de l'envoi, et reste elle-même plafonnée.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const publicRoutes = require('../routes/public');
const { createSubmitRateLimiter, FINAL_SUBMIT_MAX, DRAFT_SAVE_MAX } = require('../utils/submit-rate-limit');

// Mesuré dans un navigateur sur /f/<slug> : dix champs courts et deux textes
// longs de six phrases, avec une pause après chaque champ et chaque phrase,
// déclenchent 34 sauvegardes automatiques avant l'envoi final.
const AUTOSAVES_FOR_ONE_RESPONDENT = 34;

// Même montage que server.js, avec des compteurs neufs à chaque test.
function createRateLimitedApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api/form/:slug/submit', createSubmitRateLimiter({ skip: () => false }));
  app.use('/api', publicRoutes);
  return app;
}

let app, formSlug;

beforeEach(async () => {
  app = createRateLimitedApp();
  const login = await request(app)
    .post('/api/admin/login')
    .send({ password: 'test-password-123' });
  const form = await request(app)
    .post('/api/admin/forms')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({
      title: 'Form Rate Limit',
      structure: {
        title: 'Form Rate Limit',
        sections: [{ id: 's1', title: 'Section', fields: [{ id: 'f1', label: 'Champ', type: 'text', required: false }] }]
      }
    });
  formSlug = form.body.slug;
});

function send(action, submissionToken) {
  return request(app)
    .post(`/api/form/${formSlug}/submit`)
    .send({ data: { f1: 'x' }, action, submission_token: submissionToken });
}

async function autosave(times) {
  let submissionToken;
  let lastResponse;
  for (let i = 0; i < times; i++) {
    lastResponse = await send('save', submissionToken);
    submissionToken = lastResponse.body.token || submissionToken;
  }
  return { submissionToken, lastResponse };
}

describe('Plafond de requêtes sur la soumission', () => {
  test('après ses sauvegardes automatiques, le répondant peut encore envoyer', async () => {
    const { submissionToken, lastResponse } = await autosave(AUTOSAVES_FOR_ONE_RESPONDENT);
    expect(lastResponse.status).toBe(200);

    const res = await send('submit', submissionToken);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('submitted');
  });

  // Le plafond des brouillons se lit dans l'en-tête RateLimit-Limit plutôt
  // qu'en envoyant plusieurs centaines de requêtes.
  test('les brouillons restent plafonnés, sur un compteur distinct de l\'envoi final', async () => {
    const draft = await send('save');
    const finalSubmit = await send('submit');

    expect(draft.headers['ratelimit-limit']).toBe(String(DRAFT_SAVE_MAX));
    expect(draft.headers['ratelimit-remaining']).toBe(String(DRAFT_SAVE_MAX - 1));
    expect(finalSubmit.headers['ratelimit-limit']).toBe(String(FINAL_SUBMIT_MAX));
    expect(finalSubmit.headers['ratelimit-remaining']).toBe(String(FINAL_SUBMIT_MAX - 1));
  });

  test('l\'envoi final reste plafonné, sans bloquer les brouillons', async () => {
    for (let i = 0; i < FINAL_SUBMIT_MAX; i++) {
      await send('submit');
    }

    const refusedSubmit = await send('submit');
    const draft = await send('save');

    expect(refusedSubmit.status).toBe(429);
    expect(draft.status).toBe(200);
  });
});
