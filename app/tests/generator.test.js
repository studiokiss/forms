/**
 * Tests de la validation de generator : seule la valeur "pseudo" est
 * acceptée, et seulement sur un champ de type text.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const { findStructureError } = require('../utils/form-structure');

function structureWith(field) {
  return { title: 'Formulaire', sections: [{ id: 's1', title: 'Section', fields: [{ id: 'prenom', label: 'Pseudo', ...field }] }] };
}

describe('findStructureError - generator', () => {
  test('"pseudo" sur un champ text', () => {
    expect(findStructureError(structureWith({ type: 'text', generator: 'pseudo' }))).toBeNull();
  });

  test('champ sans generator', () => {
    expect(findStructureError(structureWith({ type: 'textarea' }))).toBeNull();
  });

  test.each([
    ['autre nom', 'prenom'],
    ['booléen', true],
    ['tableau', ['pseudo']],
    ['chaîne vide', '']
  ])('valeur refusée : %s', (label, generator) => {
    expect(findStructureError(structureWith({ type: 'text', generator }))).toMatch(/generator du champ « prenom ».*"pseudo"/);
  });

  test.each(['textarea', 'email', 'radio', 'checkbox', 'select'])('refusé sur un champ %s', (type) => {
    expect(findStructureError(structureWith({ type, generator: 'pseudo', options: ['A'] }))).toMatch(/réservé aux champs de type text/);
  });

  test('structure en chaîne JSON', () => {
    expect(findStructureError(JSON.stringify(structureWith({ type: 'date', generator: 'pseudo' })))).toMatch(/réservé aux champs de type text/);
  });
});

describe('Admin - generator à la création et à la modification d\'un formulaire', () => {
  let app, adminToken;

  beforeAll(async () => {
    app = express();
    app.use(express.json());
    app.use('/api/admin', adminRoutes);
    const res = await request(app).post('/api/admin/login').send({ password: 'test-password-123' });
    adminToken = res.body.token;
  });

  function adminSend(method, path, body) {
    return request(app)[method](`/api/admin${path}`).set('Authorization', `Bearer ${adminToken}`).send(body);
  }

  test('création avec generator valide : enregistré tel quel', async () => {
    const res = await adminSend('post', '/forms', { title: 'Valide', structure: structureWith({ type: 'text', generator: 'pseudo' }) });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body.structure).sections[0].fields[0].generator).toBe('pseudo');
  });

  test('création avec generator inconnu : 400', async () => {
    const res = await adminSend('post', '/forms', { title: 'Invalide', structure: structureWith({ type: 'text', generator: 'uuid' }) });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/generator du champ « prenom »/);
  });

  test('modification vers un generator sur un champ textarea : 400, structure conservée', async () => {
    const form = (await adminSend('post', '/forms', { title: 'À modifier', structure: structureWith({ type: 'text' }) })).body;

    const res = await adminSend('put', `/forms/${form.id}`, { structure: structureWith({ type: 'textarea', generator: 'pseudo' }) });

    expect(res.status).toBe(400);
    expect((await adminSend('get', `/forms/${form.id}`)).body.structure).toBe(form.structure);
  });
});
