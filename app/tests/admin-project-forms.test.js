/**
 * Tests liste des projets côté admin
 * GET /api/admin/projects renvoie, pour chaque projet, ses formulaires dans
 * l'ordre de position, avec leur slug et leur nombre de soumissions.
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

let app, adminToken;

beforeAll(async () => {
  app = createTestApp();
  const res = await request(app)
    .post('/api/admin/login')
    .send({ password: 'test-password-123' });
  adminToken = res.body.token;
});

function adminGet(path) {
  return request(app).get(`/api/admin${path}`).set('Authorization', `Bearer ${adminToken}`);
}

function adminSend(method, path, body) {
  return request(app)[method](`/api/admin${path}`).set('Authorization', `Bearer ${adminToken}`).send(body);
}

async function createGabarit(title) {
  const structure = {
    title,
    sections: [{ id: 's1', title: 'Section', fields: [{ id: 'f1', label: 'Champ', type: 'text', required: false }] }]
  };
  return (await adminSend('post', '/forms', { title, structure })).body;
}

async function findListedProject(projectId) {
  const projects = (await adminGet('/projects')).body;
  return projects.find(project => project.id === projectId);
}

describe('Admin - formulaires listés dans GET /api/admin/projects', () => {
  test('projet à deux formulaires : titre, slug, statut et soumissions, dans l\'ordre de position', async () => {
    const first = await createGabarit('Premier formulaire');
    const second = await createGabarit('Second formulaire');
    const project = (await adminSend('post', '/projects', { name: 'Projet à deux', template_ids: [first.id, second.id] })).body;
    const instances = (await adminGet(`/forms?project_id=${project.id}`)).body;
    await request(app).post(`/api/form/${instances[1].slug}/submit`).send({ data: { f1: 'a' }, action: 'submit' });
    await request(app).post(`/api/form/${instances[1].slug}/submit`).send({ data: { f1: 'b' }, action: 'save' });

    const listed = await findListedProject(project.id);

    expect(listed.forms.map(form => form.title)).toEqual(['Premier formulaire', 'Second formulaire']);
    expect(listed.forms.map(form => form.slug)).toEqual(instances.map(instance => instance.slug));
    expect(listed.forms.map(form => form.submissions_count)).toEqual([0, 2]);
    expect(listed.forms[0].status).toBe(instances[0].status);
  });

  test('réordonner le projet réordonne ses formulaires listés', async () => {
    const first = await createGabarit('Formulaire A');
    const second = await createGabarit('Formulaire B');
    const project = (await adminSend('post', '/projects', { name: 'Projet réordonné', template_ids: [first.id, second.id] })).body;
    const instances = (await adminGet(`/forms?project_id=${project.id}`)).body;

    await adminSend('put', `/projects/${project.id}`, { name: 'Projet réordonné', form_order: [instances[1].id, instances[0].id] });

    const listed = await findListedProject(project.id);
    expect(listed.forms.map(form => form.title)).toEqual(['Formulaire B', 'Formulaire A']);
  });

  test('projet sans formulaire : liste vide', async () => {
    const project = (await adminSend('post', '/projects', { name: 'Projet vide' })).body;

    const listed = await findListedProject(project.id);

    expect(listed.forms).toEqual([]);
    expect(listed.forms_count).toBe(0);
  });

  test('un formulaire n\'apparaît que sous son projet', async () => {
    const gabarit = await createGabarit('Formulaire isolé');
    const owner = (await adminSend('post', '/projects', { name: 'Projet propriétaire', template_ids: [gabarit.id] })).body;
    const other = (await adminSend('post', '/projects', { name: 'Projet voisin' })).body;

    const listedOwner = await findListedProject(owner.id);
    const listedOther = await findListedProject(other.id);

    expect(listedOwner.forms).toHaveLength(1);
    expect(listedOther.forms).toEqual([]);
  });
});
