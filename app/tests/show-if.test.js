/**
 * Tests de la validation de show_if : la règle elle-même, puis son
 * application à la création et à la modification d'un formulaire par l'admin.
 */

const request = require('supertest');
const express = require('express');

process.env.ADMIN_PASSWORD = 'test-password-123';
process.env.ADMIN_URL_PATH = 'test-admin';
process.env.NODE_ENV = 'test';

const adminRoutes = require('../routes/admin');
const { findStructureError } = require('../utils/form-structure');

function structureWith(showIf, { conditionalFirst = false } = {}) {
  const source = { id: 'outils', label: 'Outils', type: 'checkbox', options: ['Un VPN', 'Tor', 'Aucun'] };
  const conditional = { id: 'detail', label: 'Lequel ?', type: 'text', show_if: showIf };
  return {
    title: 'Formulaire',
    sections: [
      { id: 's1', title: 'Première', fields: conditionalFirst ? [conditional] : [source] },
      { id: 's2', title: 'Seconde', fields: conditionalFirst ? [source] : [conditional] }
    ]
  };
}

describe('findStructureError - show_if', () => {
  test('règle valide vers un champ d\'une section précédente', () => {
    expect(findStructureError(structureWith({ field: 'outils', includes: ['Un VPN', 'Tor'] }))).toBeNull();
  });

  test('structure sans aucun show_if', () => {
    expect(findStructureError({ title: 'Vide', sections: [] })).toBeNull();
    expect(findStructureError(structureWith(undefined))).toBeNull();
  });

  test('structure transmise en chaîne JSON', () => {
    expect(findStructureError(JSON.stringify(structureWith({ field: 'outils', includes: ['Tor'] })))).toBeNull();
    expect(findStructureError(JSON.stringify(structureWith({ field: 'inconnu', includes: ['Tor'] })))).toMatch(/placé avant/);
  });

  test('champ désigné inexistant', () => {
    expect(findStructureError(structureWith({ field: 'inconnu', includes: ['Tor'] }))).toMatch(/« detail ».*placé avant/);
  });

  test('champ désigné placé après le champ conditionnel', () => {
    expect(findStructureError(structureWith({ field: 'outils', includes: ['Tor'] }, { conditionalFirst: true }))).toMatch(/placé avant/);
  });

  test('un champ ne peut pas dépendre de lui-même', () => {
    expect(findStructureError(structureWith({ field: 'detail', includes: ['Tor'] }))).toMatch(/placé avant/);
  });

  test.each([
    ['absent', undefined],
    ['vide', []],
    ['chaîne au lieu d\'un tableau', 'Tor'],
    ['élément qui n\'est pas une chaîne', ['Tor', 3]]
  ])('includes %s', (label, includes) => {
    expect(findStructureError(structureWith({ field: 'outils', includes }))).toMatch(/tableau non vide de chaînes/);
  });

  test.each(['text', 'textarea', 'email', 'date'])('champ désigné de type %s : refusé', (type) => {
    const structure = structureWith({ field: 'outils', includes: ['Tor'] });
    structure.sections[0].fields[0] = { id: 'outils', label: 'Outils', type };

    expect(findStructureError(structure)).toMatch(/« outils » doit être de type select, radio ou checkbox/);
  });

  test.each(['select', 'radio', 'checkbox'])('champ désigné de type %s : accepté', (type) => {
    const structure = structureWith({ field: 'outils', includes: ['Tor'] });
    structure.sections[0].fields[0].type = type;

    expect(findStructureError(structure)).toBeNull();
  });

  test('valeur de includes absente des options du champ désigné', () => {
    expect(findStructureError(structureWith({ field: 'outils', includes: ['Tor', 'Un pare-feu'] })))
      .toMatch(/« Un pare-feu » n'est pas une option du champ « outils »/);
  });

  test.each([
    ['chaîne', 'outils'],
    ['tableau', ['outils']],
    ['booléen', true]
  ])('show_if de type %s', (label, showIf) => {
    expect(findStructureError(structureWith(showIf))).toMatch(/objet \{ field, includes \}/);
  });

  test.each([
    ['JSON illisible', '{'],
    ['tableau', []],
    ['nombre', 3]
  ])('structure invalide : %s', (label, structure) => {
    expect(findStructureError(structure)).toBe('Structure de formulaire invalide');
  });
});

describe('Admin - show_if à la création et à la modification d\'un formulaire', () => {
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

  const validStructure = structureWith({ field: 'outils', includes: ['Un VPN'] });
  const invalidStructure = structureWith({ field: 'inconnu', includes: ['Un VPN'] });

  test('création avec un show_if valide : la règle est enregistrée telle quelle', async () => {
    const res = await adminSend('post', '/forms', { title: 'Valide', structure: validStructure });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body.structure).sections[1].fields[0].show_if).toEqual({ field: 'outils', includes: ['Un VPN'] });
  });

  test('création avec un show_if invalide : 400, rien n\'est créé', async () => {
    const before = (await adminSend('get', '/forms')).body.length;

    const res = await adminSend('post', '/forms', { title: 'Invalide', structure: invalidStructure });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/show_if du champ « detail »/);
    expect((await adminSend('get', '/forms')).body.length).toBe(before);
  });

  test('création sans structure : toujours acceptée', async () => {
    const res = await adminSend('post', '/forms', { title: 'Sans structure' });

    expect(res.status).toBe(200);
  });

  test('modification avec un show_if invalide : 400, la structure en place est conservée', async () => {
    const form = (await adminSend('post', '/forms', { title: 'À modifier', structure: validStructure })).body;

    const res = await adminSend('put', `/forms/${form.id}`, { structure: invalidStructure });

    expect(res.status).toBe(400);
    expect((await adminSend('get', `/forms/${form.id}`)).body.structure).toBe(form.structure);
  });

  test('modification avec un show_if valide, structure en chaîne JSON', async () => {
    const form = (await adminSend('post', '/forms', { title: 'À modifier', structure: structureWith(undefined) })).body;

    const res = await adminSend('put', `/forms/${form.id}`, { structure: JSON.stringify(validStructure) });

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body.structure).sections[1].fields[0].show_if.field).toBe('outils');
  });

  test('modification du seul statut : la structure n\'est pas revalidée', async () => {
    const form = (await adminSend('post', '/forms', { title: 'Statut', structure: validStructure })).body;

    const res = await adminSend('put', `/forms/${form.id}`, { status: 'draft' });

    expect(res.status).toBe(200);
  });
});
