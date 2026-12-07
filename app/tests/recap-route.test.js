/**
 * Tests de la route GET /api/admin/forms/:id/recap : authentification,
 * absence de jeton et d'identifiant dans la réponse, brouillons exclus par
 * défaut, justesse après suppression d'une soumission.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const publicRoutes = require('../routes/public');

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api', publicRoutes);
  return app;
}

const STRUCTURE = {
  title: 'Avant notre premier appel',
  sections: [{
    id: 'appareils',
    title: 'Vos appareils',
    fields: [
      { id: 'prenom', label: 'Un prénom ou un pseudo', type: 'text', required: true },
      { id: 'appareils', label: 'Quels appareils ?', type: 'checkbox', options: ['Mac', 'Windows'] }
    ]
  }]
};

let app, adminToken;

beforeAll(async () => {
  app = createTestApp();
  const res = await request(app).post('/api/admin/login').send({ password: 'test-password-123' });
  adminToken = res.body.token;
});

function adminGet(path) {
  return request(app).get(`/api/admin${path}`).set('Authorization', `Bearer ${adminToken}`);
}

async function createForm() {
  const res = await request(app).post('/api/admin/forms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title: STRUCTURE.title, structure: STRUCTURE });
  return res.body;
}

async function respond(form, data, action) {
  const res = await request(app).post(`/api/form/${form.slug}/submit`).send({ data, action });
  return res.body.token;
}

function macCount(recap) {
  return recap.sections[0].fields[1].options[0].count;
}

describe('GET /api/admin/recap/forms', () => {
  test('sans authentification : 401', async () => {
    const res = await request(app).get('/api/admin/recap/forms');

    expect(res.status).toBe(401);
  });

  test('chaque formulaire avec son projet et ses seules réponses envoyées', async () => {
    const gabarit = await createForm();
    const project = (await request(app).post('/api/admin/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Asso des hérissons', template_ids: [gabarit.id] })).body;
    const instance = (await adminGet(`/forms?project_id=${project.id}`)).body[0];
    await respond(instance, { prenom: 'Hérisson' }, 'submit');
    await respond(instance, { prenom: 'Loutre' }, 'submit');
    await respond(instance, { prenom: 'Blaireau' }, 'save');

    const forms = (await adminGet('/recap/forms')).body;

    expect(forms.find(form => form.id === instance.id)).toEqual({
      id: instance.id, title: STRUCTURE.title, project_id: project.id, project_name: 'Asso des hérissons', submitted_count: 2
    });
    expect(forms.find(form => form.id === gabarit.id)).toEqual({
      id: gabarit.id, title: STRUCTURE.title, project_id: null, project_name: null, submitted_count: 0
    });
  });

  test('les formulaires d\'un projet sortent avant les formulaires hors projet', async () => {
    const forms = (await adminGet('/recap/forms')).body;
    const firstOutsideProject = forms.findIndex(form => form.project_id === null);

    expect(forms.slice(firstOutsideProject).every(form => form.project_id === null)).toBe(true);
  });
});

describe('GET /api/admin/forms/:id/recap', () => {
  test('sans authentification : 401', async () => {
    const form = await createForm();

    const res = await request(app).get(`/api/admin/forms/${form.id}/recap`);

    expect(res.status).toBe(401);
  });

  test('jeton de session inconnu : 401', async () => {
    const form = await createForm();

    const res = await request(app).get(`/api/admin/forms/${form.id}/recap`).set('Authorization', 'Bearer inconnu');

    expect(res.status).toBe(401);
  });

  test('identifiant invalide : 400, formulaire inconnu : 404', async () => {
    expect((await adminGet('/forms/abc/recap')).status).toBe(400);
    expect((await adminGet('/forms/999999/recap')).status).toBe(404);
  });

  test('include_drafts autre que 0 ou 1 : 400', async () => {
    const form = await createForm();

    const res = await adminGet(`/forms/${form.id}/recap?include_drafts=oui`);

    expect(res.status).toBe(400);
  });

  test('renvoie le titre, les compteurs et les décomptes du formulaire demandé seulement', async () => {
    const form = await createForm();
    const otherForm = await createForm();
    await respond(form, { prenom: 'Hérisson', appareils: ['Mac'] }, 'submit');
    await respond(otherForm, { prenom: 'Loutre', appareils: ['Mac'] }, 'submit');

    const res = await adminGet(`/forms/${form.id}/recap`);

    expect(res.status).toBe(200);
    expect(res.body.form).toEqual({ id: form.id, title: STRUCTURE.title });
    expect(res.body.counts).toEqual({ submitted: 1, draft: 0 });
    expect(res.body.sections[0].fields[1].options[0]).toEqual({ label: 'Mac', count: 1, respondents: ['Hérisson'] });
  });

  test('joint le compte rendu rédigé du même formulaire', async () => {
    const form = await createForm();
    await respond(form, { prenom: 'Hérisson', appareils: ['Mac'] }, 'submit');

    const { summary } = (await adminGet(`/forms/${form.id}/recap`)).body;

    expect(summary.participation.sentences[0]).toBe('1 personne a envoyé ses réponses.');
    expect(summary.sections[0].questions.map(question => question.id)).toEqual(['appareils']);
    expect(summary.text.split('\n')[0]).toBe(STRUCTURE.title);
  });

  test('ni jeton de soumission ni identifiant dans la réponse', async () => {
    const form = await createForm();
    const sentToken = await respond(form, { prenom: 'Hérisson', appareils: ['Mac'] }, 'submit');
    const draftToken = await respond(form, { prenom: 'Loutre', appareils: ['Windows'] }, 'save');

    const body = JSON.stringify((await adminGet(`/forms/${form.id}/recap?include_drafts=1`)).body);

    expect(body).not.toContain(sentToken);
    expect(body).not.toContain(draftToken);
    expect(body).not.toMatch(/"(token|ip|form_id|submission_id)"/);
  });

  test('brouillons exclus par défaut, inclus avec include_drafts=1', async () => {
    const form = await createForm();
    await respond(form, { prenom: 'Hérisson', appareils: ['Mac'] }, 'submit');
    await respond(form, { prenom: 'Loutre', appareils: ['Mac'] }, 'save');

    const byDefault = (await adminGet(`/forms/${form.id}/recap`)).body;
    const withDrafts = (await adminGet(`/forms/${form.id}/recap?include_drafts=1`)).body;

    expect(byDefault.include_drafts).toBe(false);
    expect(byDefault.counts).toEqual({ submitted: 1, draft: 1 });
    expect(macCount(byDefault)).toBe(1);
    expect(withDrafts.include_drafts).toBe(true);
    expect(macCount(withDrafts)).toBe(2);
  });

  test('après suppression d\'une soumission par l\'admin, le récap ne la compte plus', async () => {
    const form = await createForm();
    await respond(form, { prenom: 'Hérisson', appareils: ['Mac'] }, 'submit');
    await respond(form, { prenom: 'Loutre', appareils: ['Mac'] }, 'submit');
    const submissions = (await adminGet(`/forms/${form.id}/submissions`)).body;
    const deleted = submissions.find(submission => JSON.parse(submission.data).prenom === 'Hérisson');

    await request(app).delete(`/api/admin/submissions/${deleted.id}`).set('Authorization', `Bearer ${adminToken}`);
    const recap = (await adminGet(`/forms/${form.id}/recap`)).body;

    expect(recap.counts).toEqual({ submitted: 1, draft: 0 });
    expect(recap.respondents.map(respondent => respondent.name)).toEqual(['Loutre']);
    expect(macCount(recap)).toBe(1);
  });
});
