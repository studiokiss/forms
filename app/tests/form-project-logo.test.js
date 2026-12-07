/**
 * Tests logo du projet sur la route publique du formulaire
 * GET /api/form/:slug renvoie le logo et le nom du projet rattaché, et rien
 * d'autre sur le projet.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const publicRoutes = require('../routes/public');
const db = require('../database');

const LOGO_PATH = '/uploads/logos/logo-1700000000000-123456789.jpg';
const WEBHOOK_URL = 'https://discord.com/api/webhooks/123456789/logo-test';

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

async function createGabarit(title) {
  const structure = {
    title,
    sections: [{ id: 's1', title: 'Section', fields: [{ id: 'f1', label: 'Champ', type: 'text', required: false }] }]
  };
  return (await request(app)
    .post('/api/admin/forms')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ title, structure })).body;
}

async function createProjectForm(projectName, logo) {
  const gabarit = await createGabarit(`Form ${projectName}`);
  const project = (await request(app)
    .post('/api/admin/projects')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: projectName, discord_webhook: WEBHOOK_URL, template_ids: [gabarit.id] })).body;
  db.prepare('UPDATE projects SET logo = ? WHERE id = ?').run(logo, project.id);
  const instance = (await request(app)
    .get(`/api/admin/forms?project_id=${project.id}`)
    .set('Authorization', `Bearer ${adminToken}`)).body[0];
  return { project, instance };
}

describe('Public - logo du projet sur GET /api/form/:slug', () => {
  test('formulaire d\'un projet avec logo : renvoie le logo et le nom, rien d\'autre du projet', async () => {
    const { project, instance } = await createProjectForm('Association Logo', LOGO_PATH);

    const res = await request(app).get(`/api/form/${instance.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.project).toEqual({ name: 'Association Logo', logo: LOGO_PATH });
    expect(JSON.stringify(res.body)).not.toContain(project.slug);
    expect(JSON.stringify(res.body)).not.toContain('discord');
  });

  test('formulaire d\'un projet sans logo : aucune information de projet', async () => {
    const { instance } = await createProjectForm('Projet Sans Logo', null);

    const res = await request(app).get(`/api/form/${instance.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.project).toBeNull();
  });

  test('formulaire hors projet : aucune information de projet', async () => {
    const gabarit = await createGabarit('Gabarit Hors Projet');

    const res = await request(app).get(`/api/form/${gabarit.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.project).toBeNull();
  });

  test.each([
    'https://exemple.test/logo.jpg',
    '//exemple.test/logo.jpg',
    '/uploads/logos/../../admin.html',
    '/uploads/logos/logo.jpg?x="><script>',
    'javascript:alert(1)'
  ])('logo hors du dossier des logos (%s) : non renvoyé', async (logo) => {
    const { instance } = await createProjectForm('Projet Logo Douteux', logo);

    const res = await request(app).get(`/api/form/${instance.slug}`);

    expect(res.status).toBe(200);
    expect(res.body.project).toBeNull();
  });
});
