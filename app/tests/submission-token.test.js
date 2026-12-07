/**
 * Tests jeton de soumission
 * Les routes publiques n'identifient une soumission que par un jeton non
 * devinable, lié au formulaire du slug. L'identifiant numérique, énumérable,
 * n'est ni accepté ni renvoyé.
 */

const request = require('supertest');
const express = require('express');
const Database = require('better-sqlite3');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const publicRoutes = require('../routes/public');
const db = require('../database');
const { isSubmissionToken, migrateSubmissionTokens } = require('../utils/submission-token');

const UNKNOWN_TOKEN = 'A'.repeat(32);

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/admin', adminRoutes);
  app.use('/api', publicRoutes);
  return app;
}

let app, adminToken;

beforeAll(async () => {
  app = createTestApp();
  const res = await request(app)
    .post('/api/admin/login')
    .send({ password: 'test-password-123' });
  adminToken = res.body.token;
});

async function createForm(title) {
  const structure = {
    title,
    sections: [{
      id: 's1',
      title: 'Section',
      fields: [{ id: 'f1', label: 'Champ', type: 'text', required: false }]
    }]
  };
  return (await request(app)
    .post('/api/admin/forms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title, structure })).body;
}

async function createProjectForm(name) {
  const gabarit = await createForm(`Form ${name}`);
  const project = (await request(app)
    .post('/api/admin/projects')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name, template_ids: [gabarit.id] })).body;
  const instance = (await request(app)
    .get(`/api/admin/forms?project_id=${project.id}`)
    .set('Authorization', `Bearer ${adminToken}`)).body[0];
  return { project, instance };
}

async function saveDraft(slug, value) {
  return (await request(app)
    .post(`/api/form/${slug}/submit`)
    .send({ data: { f1: value }, action: 'save' })).body;
}

function storedData(submissionToken) {
  const row = db.prepare('SELECT data FROM submissions WHERE token = ?').get(submissionToken);
  return JSON.parse(row.data);
}

function countSubmissions(formId) {
  return db.prepare('SELECT COUNT(*) AS count FROM submissions WHERE form_id = ?').get(formId).count;
}

describe('Public - jeton de soumission', () => {
  test('créer, reprendre puis soumettre : une seule soumission, suivie par son jeton', async () => {
    const form = await createForm('Parcours normal');

    const created = await saveDraft(form.slug, 'premier jet');
    expect(isSubmissionToken(created.token)).toBe(true);

    const resumed = await request(app)
      .get(`/api/form/${form.slug}/submission`).set('X-Submission-Token', created.token);
    expect(resumed.status).toBe(200);
    expect(resumed.body.data.f1).toBe('premier jet');
    expect(resumed.body.status).toBe('draft');

    const submitted = await request(app)
      .post(`/api/form/${form.slug}/submit`)
      .send({ data: { f1: 'version finale' }, action: 'submit', submission_token: created.token });
    expect(submitted.status).toBe(200);
    expect(submitted.body.token).toBe(created.token);
    expect(submitted.body.status).toBe('submitted');

    expect(countSubmissions(form.id)).toBe(1);
    expect(storedData(created.token).f1).toBe('version finale');
  });

  test('les réponses publiques ne contiennent pas l\'identifiant numérique', async () => {
    const { project, instance } = await createProjectForm('Sans identifiant');

    const created = await request(app)
      .post(`/api/form/${instance.slug}/submit`)
      .send({ data: { f1: 'x' }, action: 'save' });
    const byToken = await request(app)
      .get(`/api/form/${instance.slug}/submission`).set('X-Submission-Token', created.body.token);
    const latest = await request(app)
      .get(`/api/form/${instance.slug}/submission?project_slug=${project.slug}`);

    expect(latest.body.token).toBe(created.body.token);
    expect(created.body).not.toHaveProperty('id');
    expect(byToken.body).not.toHaveProperty('id');
    expect(latest.body).not.toHaveProperty('id');
  });

  test('lecture par le jeton d\'un autre formulaire : même refus qu\'un jeton inconnu', async () => {
    const formA = await createForm('Formulaire A');
    const formB = await createForm('Formulaire B');
    const submissionA = await saveDraft(formA.slug, 'réponse confidentielle de A');

    const foreign = await request(app)
      .get(`/api/form/${formB.slug}/submission`).set('X-Submission-Token', submissionA.token);
    const unknown = await request(app)
      .get(`/api/form/${formB.slug}/submission`).set('X-Submission-Token', UNKNOWN_TOKEN);

    expect(foreign.status).toBe(404);
    expect(foreign.status).toBe(unknown.status);
    expect(foreign.body).toEqual(unknown.body);
    expect(JSON.stringify(foreign.body)).not.toContain('confidentielle');
  });

  test('écriture par le jeton d\'un autre formulaire : refusée, données intactes', async () => {
    const formA = await createForm('Formulaire A écriture');
    const formB = await createForm('Formulaire B écriture');
    const submissionA = await saveDraft(formA.slug, 'réponse de A');

    const foreign = await request(app)
      .post(`/api/form/${formB.slug}/submit`)
      .send({ data: { f1: 'écrasement' }, action: 'save', submission_token: submissionA.token });
    const unknown = await request(app)
      .post(`/api/form/${formB.slug}/submit`)
      .send({ data: { f1: 'écrasement' }, action: 'save', submission_token: UNKNOWN_TOKEN });

    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual(unknown.body);
    expect(storedData(submissionA.token).f1).toBe('réponse de A');
    expect(countSubmissions(formB.id)).toBe(0);
  });

  test('écriture par un jeton inconnu : refusée, aucune soumission créée', async () => {
    const form = await createForm('Jeton inconnu');

    const res = await request(app)
      .post(`/api/form/${form.slug}/submit`)
      .send({ data: { f1: 'x' }, action: 'save', submission_token: UNKNOWN_TOKEN });

    expect(res.status).toBe(404);
    expect(countSubmissions(form.id)).toBe(0);
  });

  test('lecture par identifiant numérique : refusée', async () => {
    const form = await createForm('Lecture numérique');
    const created = await saveDraft(form.slug, 'réponse à protéger');
    const numericId = db.prepare('SELECT id FROM submissions WHERE token = ?').get(created.token).id;

    const res = await request(app)
      .get(`/api/form/${form.slug}/submission?submission_id=${numericId}`);

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('réponse à protéger');
  });

  test('écriture par identifiant numérique : refusée, données intactes, aucune soumission créée', async () => {
    const form = await createForm('Écriture numérique');
    const created = await saveDraft(form.slug, 'réponse à protéger');
    const numericId = db.prepare('SELECT id FROM submissions WHERE token = ?').get(created.token).id;

    const res = await request(app)
      .post(`/api/form/${form.slug}/submit`)
      .send({ data: { f1: 'écrasement' }, action: 'save', submission_id: numericId });

    expect(res.status).toBe(400);
    expect(storedData(created.token).f1).toBe('réponse à protéger');
    expect(countSubmissions(form.id)).toBe(1);
  });

  test('identifiant numérique passé à la place du jeton : refusé', async () => {
    const form = await createForm('Numérique dans le jeton');
    const created = await saveDraft(form.slug, 'réponse à protéger');
    const numericId = db.prepare('SELECT id FROM submissions WHERE token = ?').get(created.token).id;

    const read = await request(app)
      .get(`/api/form/${form.slug}/submission`).set('X-Submission-Token', numericId);
    const write = await request(app)
      .post(`/api/form/${form.slug}/submit`)
      .send({ data: { f1: 'écrasement' }, action: 'save', submission_token: numericId });

    expect(read.status).toBe(400);
    expect(write.status).toBe(400);
    expect(storedData(created.token).f1).toBe('réponse à protéger');
  });

  test('jeton vide en lecture : refusé, sans repli sur la dernière soumission', async () => {
    const form = await createForm('Jeton vide');
    await saveDraft(form.slug, 'réponse à protéger');

    const res = await request(app)
      .get(`/api/form/${form.slug}/submission`).set('X-Submission-Token', '');

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('réponse à protéger');
  });
});

describe('Public - reprise sans jeton réservée au lien du projet', () => {
  test('avec le seul slug du formulaire : rien, comme un formulaire sans soumission', async () => {
    const { instance } = await createProjectForm('Reprise slug seul');
    const { instance: emptyInstance } = await createProjectForm('Reprise sans soumission');
    await saveDraft(instance.slug, 'réponse à protéger');

    const res = await request(app).get(`/api/form/${instance.slug}/submission`);
    const empty = await request(app).get(`/api/form/${emptyInstance.slug}/submission`);

    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
    expect(res.status).toBe(empty.status);
    expect(res.body).toEqual(empty.body);
  });

  test('avec le slug du projet du formulaire : la dernière soumission', async () => {
    const { project, instance } = await createProjectForm('Reprise bon projet');
    const created = await saveDraft(instance.slug, 'réponse du client');

    const res = await request(app)
      .get(`/api/form/${instance.slug}/submission?project_slug=${project.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.data.f1).toBe('réponse du client');
    expect(res.body.token).toBe(created.token);
  });

  test.each([
    ['le slug d\'un autre projet', otherProject => `?project_slug=${otherProject.slug}`],
    ['un slug de projet inconnu', () => '?project_slug=projet-inconnu'],
    ['un slug de projet vide', () => '?project_slug='],
    ['le slug du formulaire à la place de celui du projet', (otherProject, instance) => `?project_slug=${instance.slug}`]
  ])('avec %s : rien', async (label, buildQuery) => {
    const { instance } = await createProjectForm('Reprise mauvais projet');
    const { project: otherProject } = await createProjectForm('Autre projet');
    await saveDraft(instance.slug, 'réponse à protéger');

    const res = await request(app)
      .get(`/api/form/${instance.slug}/submission${buildQuery(otherProject, instance)}`);

    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
  });

  test('formulaire hors projet : aucune reprise sans jeton, quel que soit le slug présenté', async () => {
    const form = await createForm('Hors projet');
    const { project } = await createProjectForm('Projet sans rapport');
    await saveDraft(form.slug, 'réponse à protéger');

    const res = await request(app)
      .get(`/api/form/${form.slug}/submission?project_slug=${project.slug}`);

    expect(res.body).toBeNull();
  });

  test('écriture sans jeton : toujours une soumission neuve, la dernière reste intacte', async () => {
    const { instance } = await createProjectForm('Écriture sans jeton');
    const first = await saveDraft(instance.slug, 'réponse du premier');

    const second = await saveDraft(instance.slug, 'réponse du second');

    expect(second.token).not.toBe(first.token);
    expect(countSubmissions(instance.id)).toBe(2);
    expect(storedData(first.token).f1).toBe('réponse du premier');
  });

  test('aucune réponse accessible par le slug du formulaire ne révèle le slug du projet', async () => {
    const { project, instance } = await createProjectForm('Slug projet caché');
    db.prepare('UPDATE projects SET logo = ? WHERE id = ?').run('/uploads/logos/logo-1.jpg', project.id);

    const formRes = await request(app).get(`/api/form/${instance.slug}`);
    const submitRes = await request(app)
      .post(`/api/form/${instance.slug}/submit`)
      .send({ data: { f1: 'x' }, action: 'submit' });
    const readRes = await request(app)
      .get(`/api/form/${instance.slug}/submission`).set('X-Submission-Token', submitRes.body.token);

    for (const res of [formRes, submitRes, readRes]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(project.slug);
    }
  });
});

describe('Migration - jeton des soumissions existantes', () => {
  function createLegacyDatabase() {
    const legacyDb = new Database(':memory:');
    legacyDb.exec(`
      CREATE TABLE submissions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        form_id INTEGER NOT NULL,
        data TEXT NOT NULL,
        status TEXT DEFAULT 'draft'
      );
      INSERT INTO submissions (form_id, data) VALUES (1, '{"f1":"a"}'), (1, '{"f1":"b"}'), (2, '{"f1":"c"}');
    `);
    return legacyDb;
  }

  function readTokens(legacyDb) {
    return legacyDb.prepare('SELECT token FROM submissions ORDER BY id').all().map(row => row.token);
  }

  test('dote chaque ancienne ligne d\'un jeton distinct, sans toucher aux données', () => {
    const legacyDb = createLegacyDatabase();

    migrateSubmissionTokens(legacyDb);

    const tokens = readTokens(legacyDb);
    expect(tokens).toHaveLength(3);
    expect(tokens.every(isSubmissionToken)).toBe(true);
    expect(new Set(tokens).size).toBe(3);
    expect(legacyDb.prepare('SELECT data FROM submissions WHERE id = 2').get().data).toBe('{"f1":"b"}');
  });

  test('relancée, ne change aucun jeton', () => {
    const legacyDb = createLegacyDatabase();
    migrateSubmissionTokens(legacyDb);
    const tokensAfterFirstRun = readTokens(legacyDb);

    migrateSubmissionTokens(legacyDb);

    expect(readTokens(legacyDb)).toEqual(tokensAfterFirstRun);
  });

  test('pose un index unique sur le jeton', () => {
    const legacyDb = createLegacyDatabase();
    migrateSubmissionTokens(legacyDb);
    const [existingToken] = readTokens(legacyDb);

    expect(() => {
      legacyDb.prepare('INSERT INTO submissions (form_id, data, token) VALUES (1, ?, ?)').run('{}', existingToken);
    }).toThrow(/UNIQUE/);
  });
});
