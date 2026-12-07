/**
 * Durcissement des routes publiques : forme des réponses, chemins à barres
 * doublées, lien projet d'un formulaire à plusieurs répondants.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const rateLimit = require('express-rate-limit');
const adminRoutes = require('../routes/admin');
const publicRoutes = require('../routes/public');
const { rejectAmbiguousPath } = require('../utils/reject-ambiguous-path');
const { findAnswersError, MAX_TEXT_LENGTH, MAX_CHOICE_COUNT } = require('../utils/answers-validation');

const LOGIN_MAX = 2;

// Même ordre de montage que server.js.
function createApp() {
  const app = express();
  app.use(rejectAmbiguousPath);
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/admin/login', rateLimit({ windowMs: 60000, max: LOGIN_MAX }));
  app.use('/api/admin', adminRoutes);
  app.use('/api', publicRoutes);
  return app;
}

// Écrit à la main : le sérialiseur de supertest ne supporte pas cette profondeur.
function deeplyNestedBody(depth) {
  return `{"data":{"f1":${'['.repeat(depth)}"x"${']'.repeat(depth)}},"action":"save"}`;
}

let app, token;

beforeAll(async () => {
  app = createApp();
  const login = await request(app).post('/api/admin/login').send({ password: 'test-password-123' });
  token = login.body.token;
});

async function createForm(projectId) {
  const res = await request(app)
    .post('/api/admin/forms')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Durcissement',
      project_id: projectId,
      structure: { title: 'Durcissement', sections: [{ id: 's1', title: 'S', fields: [{ id: 'f1', label: 'Champ', type: 'text' }] }] }
    });
  return res.body;
}

function save(slug, data) {
  return request(app).post(`/api/form/${slug}/submit`).send({ data, action: 'save' });
}

describe('forme des réponses', () => {
  test.each([
    ['texte', { f1: 'bonjour' }],
    ['liste de textes', { f1: ['a', 'b'] }],
    ['liste vide, nombre, booléen, null', { a: [], b: 3, c: true, d: null }]
  ])('accepte : %s', (_label, answers) => {
    expect(findAnswersError(answers)).toBeNull();
  });

  test.each([
    ['tableau à la racine', ['a']],
    ['objet imbriqué', { f1: { toString: 'x' } }],
    ['tableau imbriqué', { f1: [['a']] }],
    ['liste de nombres', { f1: [1, 2] }],
    ['texte trop long', { f1: 'x'.repeat(MAX_TEXT_LENGTH + 1) }],
    ['trop de choix', { f1: Array(MAX_CHOICE_COUNT + 1).fill('a') }],
    ['nombre non fini', { f1: Infinity }]
  ])('refuse : %s', (_label, answers) => {
    expect(findAnswersError(answers)).toEqual(expect.any(String));
  });

  test('une réponse très imbriquée est refusée et le récap reste lisible', async () => {
    const form = await createForm();
    const refused = await request(app)
      .post(`/api/form/${form.slug}/submit`)
      .set('Content-Type', 'application/json')
      .send(deeplyNestedBody(6000));
    expect(refused.status).toBe(400);

    const recap = await request(app)
      .get(`/api/admin/forms/${form.id}/recap?include_drafts=1`)
      .set('Authorization', `Bearer ${token}`);
    expect(recap.status).toBe(200);
  });

  test('les données partagées d\'un projet suivent la même règle', async () => {
    const project = await request(app)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Projet durci' });
    const refused = await request(app)
      .post(`/api/project/${project.body.slug}/shared-data`)
      .send({ data: { nom: { imbrique: true } } });
    expect(refused.status).toBe(400);
  });
});

describe('chemins à barres obliques doublées', () => {
  test('la connexion par /api/admin//login est introuvable, donc hors d\'atteinte sans plafond', async () => {
    const res = await request(app).post('/api/admin//login').send({ password: 'faux' });
    expect(res.status).toBe(404);
  });

  test('l\'envoi par /api//form/<slug>/submit est introuvable', async () => {
    const form = await createForm();
    const res = await request(app).post(`/api//form/${form.slug}/submit`).send({ data: { f1: 'x' }, action: 'submit' });
    expect(res.status).toBe(404);
  });

  test('les variantes de casse et de barre finale restent sous le plafond', async () => {
    const limited = createApp();
    const paths = ['/api/admin/login', '/API/Admin/Login', '/api/admin/login/'];
    const statuses = [];
    for (const path of paths) {
      statuses.push((await request(limited).post(path).send({ password: 'faux' })).status);
    }
    expect(statuses).toEqual([401, 401, 429]);
  });
});

describe('lien projet et formulaire à plusieurs répondants', () => {
  test('la reprise sans jeton ne rend plus rien dès la deuxième soumission', async () => {
    const project = await request(app)
      .post('/api/admin/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Collectif' });
    const form = await createForm(project.body.id);
    const resume = () => request(app).get(`/api/form/${form.slug}/submission?project_slug=${project.body.slug}`);

    await save(form.slug, { f1: 'première personne' });
    expect((await resume()).body.data).toEqual({ f1: 'première personne' });

    await save(form.slug, { f1: 'deuxième personne' });
    const closed = await resume();
    expect(closed.status).toBe(200);
    expect(closed.body).toBeNull();
  });

  test('un jeton passé dans l\'URL est refusé : il doit voyager en en-tête', async () => {
    const form = await createForm();
    const created = await save(form.slug, { f1: 'x' });
    const res = await request(app).get(`/api/form/${form.slug}/submission?submission_token=${created.body.token}`);
    expect(res.status).toBe(400);
  });
});
