/**
 * Tests des réponses manquantes de la page publique : quels champs manquent,
 * quelle phrase pour chaque type, quel résumé. Le module est un script de
 * navigateur sans export : il est évalué dans un contexte isolé, et seule sa
 * partie sans DOM est couverte ici.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const context = {};
vm.createContext(context);
['form-conditions.js', 'form-validation.js'].forEach(file => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), context);
});
const { evaluateFieldVisibility, listMissingFields, describeMissingAnswer, describeProblemCount } = context;

const SECTIONS = [
  {
    id: 's1',
    fields: [
      { id: 'pseudo', type: 'text', required: true, generator: 'pseudo' },
      { id: 'referent', type: 'radio', required: true, options: ['Oui', 'Non'] },
      { id: 'outils', type: 'checkbox', required: true, options: ['VPN', 'Tor'] },
      { id: 'note', type: 'textarea' }
    ]
  },
  {
    id: 's2',
    fields: [
      { id: 'nas', type: 'select', required: true, options: ['Oui', 'Non'], show_if: { field: 'referent', includes: ['Oui'] } },
      { id: 'mail', type: 'email', required: true }
    ]
  }
];

function missingIds(sections, data) {
  const { hiddenFieldIds } = evaluateFieldVisibility(SECTIONS, data);
  return listMissingFields(sections, data, hiddenFieldIds).map(field => field.id);
}

describe('listMissingFields', () => {
  test('obligatoires vides : absent, chaîne vide, espaces seuls, aucune case cochée', () => {
    expect(missingIds([SECTIONS[0]], { pseudo: '   ', referent: '', outils: [] })).toEqual(['pseudo', 'referent', 'outils']);
  });

  test('champ facultatif vide et obligatoires remplis : rien ne manque', () => {
    expect(missingIds([SECTIONS[0]], { pseudo: 'Loutre', referent: 'Non', outils: ['Tor'] })).toEqual([]);
  });

  test('obligatoire masqué par show_if : pas réclamé ; affiché : réclamé', () => {
    expect(missingIds([SECTIONS[1]], { referent: 'Non', mail: 'a@b.fr' })).toEqual([]);
    expect(missingIds([SECTIONS[1]], { referent: 'Oui', mail: 'a@b.fr' })).toEqual(['nas']);
  });

  test('seules les sections demandées sont vérifiées', () => {
    expect(missingIds([SECTIONS[1]], {})).toEqual(['mail']);
    expect(missingIds(SECTIONS, {})).toEqual(['pseudo', 'referent', 'outils', 'mail']);
  });
});

describe('describeMissingAnswer', () => {
  test('une phrase par type de champ', () => {
    const sentences = ['text', 'email', 'tel', 'date', 'textarea', 'select', 'radio', 'checkbox']
      .map(type => describeMissingAnswer({ type }));

    expect(sentences).toEqual([
      'Remplissez ce champ pour continuer.',
      'Indiquez une adresse e-mail pour continuer.',
      'Indiquez un numéro de téléphone pour continuer.',
      'Indiquez une date pour continuer.',
      'Écrivez une réponse pour continuer.',
      'Choisissez une réponse pour continuer.',
      'Choisissez une réponse pour continuer.',
      'Cochez au moins une option pour continuer.'
    ]);
  });

  test('champ avec générateur de pseudo : la phrase rappelle le bouton', () => {
    expect(describeMissingAnswer(SECTIONS[0].fields[0])).toBe('Indiquez un pseudo pour continuer, ou cliquez sur « Proposer un pseudo ».');
  });
});

describe('describeProblemCount', () => {
  test('singulier, pluriel et portée', () => {
    expect(describeProblemCount(1, 0, 'dans cette partie')).toBe('Il manque 1 réponse dans cette partie.');
    expect(describeProblemCount(3, 0, 'dans ce formulaire')).toBe('Il manque 3 réponses dans ce formulaire.');
  });

  test('réponses mal formées, seules ou avec des manques', () => {
    expect(describeProblemCount(0, 1, 'dans cette partie')).toBe('Il y a 1 réponse à corriger dans cette partie.');
    expect(describeProblemCount(0, 2, 'dans cette partie')).toBe('Il y a 2 réponses à corriger dans cette partie.');
    expect(describeProblemCount(2, 1, 'dans cette partie')).toBe('Il manque 2 réponses et 1 réponse à corriger dans cette partie.');
  });
});
