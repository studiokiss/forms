/**
 * Tests de la logique d'affichage conditionnel de la page publique. Le module
 * est un script de navigateur sans export : il est évalué dans un contexte
 * isolé. Seule la partie sans DOM est couverte ici : champs masqués, copie
 * envoyée au serveur, calcul des étapes.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const context = {};
vm.createContext(context);
['form-conditions.js', 'form-steps.js'].forEach(file => {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js', file), 'utf8'), context);
});
const {
  evaluateFieldVisibility, keepShownAnswers, listOpenSectionIndexes,
  pickNextStep, pickPreviousStep, pickResumeStep, describeStepPosition
} = context;

const SECTIONS = [
  {
    id: 's1',
    fields: [
      { id: 'referent', type: 'radio', options: ['Oui', 'Non'] },
      { id: 'outils', type: 'checkbox', options: ['VPN', 'Tor', 'Aucun'] }
    ]
  },
  {
    id: 's2',
    fields: [
      { id: 'nas', type: 'radio', options: ['Oui', 'Non'], show_if: { field: 'referent', includes: ['Oui'] } },
      { id: 'marque', type: 'text', show_if: { field: 'nas', includes: ['Oui'] } },
      { id: 'lequel', type: 'text', show_if: { field: 'outils', includes: ['VPN', 'Tor'] } },
      { id: 'ancien', type: 'text', condition: { field: 'referent', value: 'Oui' } }
    ]
  }
];

function hiddenIds(data) {
  return [...evaluateFieldVisibility(SECTIONS, data).hiddenFieldIds];
}

describe('affichage conditionnel - champs masqués', () => {
  test('sans réponse au champ désigné, le champ conditionnel est masqué', () => {
    expect(hiddenIds({})).toEqual(['nas', 'marque', 'lequel', 'ancien']);
  });

  test('radio : affiché quand la réponse est une des options attendues', () => {
    expect(hiddenIds({ referent: 'Oui', nas: 'Oui', outils: ['Tor'] })).toEqual([]);
  });

  test('checkbox : affiché dès qu\'une des cases cochées est attendue', () => {
    expect(hiddenIds({ referent: 'Oui', nas: 'Oui', outils: ['Aucun', 'VPN'] })).not.toContain('lequel');
    expect(hiddenIds({ referent: 'Oui', nas: 'Oui', outils: ['Aucun'] })).toContain('lequel');
  });

  test('en chaîne : un champ qui dépend d\'un champ masqué est masqué, même si sa condition tient', () => {
    expect(hiddenIds({ referent: 'Non', nas: 'Oui', marque: 'Synology' })).toEqual(expect.arrayContaining(['nas', 'marque']));
  });
});

describe('affichage conditionnel - copie envoyée au serveur', () => {
  const answers = { referent: 'Non', nas: 'Oui', marque: 'Synology', outils: ['Aucun'], lequel: 'Mullvad', ancien: 'saisi avant', hors_structure: 'x' };

  test('les champs masqués par show_if sont retirés de la copie envoyée', () => {
    expect(keepShownAnswers(SECTIONS, answers)).toEqual({ referent: 'Non', outils: ['Aucun'], ancien: 'saisi avant', hors_structure: 'x' });
  });

  test('l\'état local n\'est pas modifié : la saisie d\'un champ masqué est conservée', () => {
    const local = { ...answers };

    keepShownAnswers(SECTIONS, local);

    expect(local).toEqual(answers);
  });

  test('masquer puis réafficher : la saisie conservée repart dans la copie envoyée', () => {
    const local = { referent: 'Oui', nas: 'Oui', marque: 'Synology' };

    local.referent = 'Non';
    expect(keepShownAnswers(SECTIONS, local)).toEqual({ referent: 'Non' });
    local.referent = 'Oui';
    expect(keepShownAnswers(SECTIONS, local)).toEqual({ referent: 'Oui', nas: 'Oui', marque: 'Synology' });
  });

  test('un champ masqué par l\'ancienne « condition » reste envoyé', () => {
    expect(hiddenIds(answers)).toContain('ancien');
    expect(keepShownAnswers(SECTIONS, answers).ancien).toBe('saisi avant');
  });
});

describe('étapes - sections ouvertes', () => {
  const sections = [
    SECTIONS[0],
    { id: 'referente', fields: [SECTIONS[1].fields[0], SECTIONS[1].fields[1]] },
    { id: 'vide', fields: [] },
    { id: 'fin', fields: [{ id: 'remarque', type: 'textarea' }] }
  ];

  test('une section dont tous les champs sont masqués est fermée, une section sans champ aussi', () => {
    expect(Array.from(listOpenSectionIndexes(sections, { referent: 'Non' }))).toEqual([0, 3]);
  });

  test('la réponse qui affiche un de ses champs rouvre la section', () => {
    expect(Array.from(listOpenSectionIndexes(sections, { referent: 'Oui' }))).toEqual([0, 1, 3]);
  });

  test('Suivant et Précédent sautent les sections fermées', () => {
    expect(pickNextStep([0, 3], 0)).toBe(3);
    expect(pickPreviousStep([0, 3], 3)).toBe(0);
  });

  test('pas d\'étape après la dernière ouverte, ni avant la première', () => {
    expect(pickNextStep([0, 1, 3], 3)).toBeUndefined();
    expect(pickPreviousStep([0, 1, 3], 0)).toBeUndefined();
  });

  test('« Partie x sur n » ne compte que les sections ouvertes', () => {
    expect(describeStepPosition([0, 3], 3)).toEqual({ position: 2, total: 2 });
    expect(describeStepPosition([0, 1, 3], 3)).toEqual({ position: 3, total: 3 });
  });
});

describe('étapes - reprise au rechargement', () => {
  test('l\'étape mémorisée est rouverte si elle est encore ouverte', () => {
    expect(pickResumeStep([0, 1, 3], '3')).toBe(3);
  });

  test.each([
    ['rien de mémorisé', null],
    ['valeur illisible', 'abc'],
    ['section fermée depuis', '2'],
    ['indice hors du formulaire', '12']
  ])('%s : première étape ouverte', (label, storedValue) => {
    expect(pickResumeStep([0, 1, 3], storedValue)).toBe(0);
  });
});
