/**
 * Tests du service de récap : décomptes par question, nom des répondants
 * (pseudo, rang, doublons, longueur), brouillons et soumissions archivées.
 */

process.env.NODE_ENV = 'test';

const { buildRecap } = require('../services/recap');
const { MAX_NAME_LENGTH } = require('../services/respondent-names');

const STRUCTURE = {
  title: 'Questionnaire',
  sections: [
    {
      id: 'appareils',
      title: 'Vos appareils',
      fields: [
        { id: 'prenom', label: 'Un prénom ou un pseudo', type: 'text', required: true },
        { id: 'appareils', label: 'Quels appareils ?', type: 'checkbox', options: ['Mac', 'Windows', 'Linux'] }
      ]
    },
    {
      id: 'mail',
      title: 'Votre boîte mail',
      fields: [
        { id: 'seconde_etape', label: 'Seconde étape ?', type: 'radio', options: ['Oui', 'Non'] },
        { id: 'remarque', label: 'Une remarque ?', type: 'textarea' }
      ]
    }
  ]
};

function row(data, status = 'submitted') {
  return { data: JSON.stringify(data), status, updated_at: '2026-12-07 10:00:00' };
}

function findField(recap, fieldId) {
  return recap.sections.flatMap(section => section.fields).find(field => field.id === fieldId);
}

function names(recap) {
  return recap.respondents.map(respondent => respondent.name);
}

describe('buildRecap - décomptes par question', () => {
  const rows = [
    row({ prenom: 'Hérisson', appareils: ['Mac', 'Linux'], seconde_etape: 'Oui', remarque: 'Rien à signaler' }),
    row({ prenom: 'Loutre', appareils: ['Mac'], seconde_etape: 'Non', remarque: '   ' }),
    row({ prenom: 'Blaireau', appareils: [], seconde_etape: '' })
  ];
  const recap = buildRecap(STRUCTURE, rows, false);

  test('sections et champs sortent dans l\'ordre de la structure', () => {
    expect(recap.sections.map(section => section.title)).toEqual(['Vos appareils', 'Votre boîte mail']);
    expect(recap.sections[1].fields.map(field => field.id)).toEqual(['seconde_etape', 'remarque']);
  });

  test('checkbox : chaque option avec son décompte et ses répondants, options non choisies à zéro', () => {
    expect(findField(recap, 'appareils').options).toEqual([
      { label: 'Mac', count: 2, respondents: ['Hérisson', 'Loutre'] },
      { label: 'Windows', count: 0, respondents: [] },
      { label: 'Linux', count: 1, respondents: ['Hérisson'] }
    ]);
  });

  test('radio : une réponse vide ne compte pour aucune option', () => {
    expect(findField(recap, 'seconde_etape').options.map(option => option.count)).toEqual([1, 1]);
    expect(findField(recap, 'seconde_etape').others).toEqual([]);
  });

  test('texte libre : répondant et réponse, réponses vides ou blanches exclues', () => {
    expect(findField(recap, 'remarque').answers).toEqual([{ respondent: 'Hérisson', value: 'Rien à signaler' }]);
  });

  test('total : nombre de répondants pris en compte dans les décomptes', () => {
    expect(recap.total).toBe(3);
  });

  test('le champ du pseudo est signalé', () => {
    expect(recap.pseudo_field_id).toBe('prenom');
  });
});

describe('buildRecap - valeurs hors options', () => {
  test('une valeur absente des options sort dans others, pas dans options', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson', appareils: ['Mac', 'Minitel'], seconde_etape: 'Peut-être' })], false);

    expect(findField(recap, 'appareils').others).toEqual([{ label: 'Minitel', count: 1, respondents: ['Hérisson'] }]);
    expect(findField(recap, 'seconde_etape').others).toEqual([{ label: 'Peut-être', count: 1, respondents: ['Hérisson'] }]);
  });

  test('une option répétée dans une même soumission ne compte qu\'une fois', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson', appareils: ['Mac', 'Mac'] })], false);

    expect(findField(recap, 'appareils').options[0].count).toBe(1);
  });

  test('une valeur qui n\'est pas une chaîne est ignorée dans un champ à options', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson', appareils: [42, { a: 1 }, null], seconde_etape: { b: 2 } })], false);

    expect(findField(recap, 'appareils').others).toEqual([]);
    expect(findField(recap, 'seconde_etape').others).toEqual([]);
  });
});

describe('buildRecap - nom des répondants', () => {
  test('pseudo rogné, espaces internes réduits', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: '  Petit   Hérisson ' })], false);

    expect(names(recap)).toEqual(['Petit Hérisson']);
  });

  test('pseudo vide, absent ou non textuel : « Réponse n° <rang> » selon l\'ordre de création', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson' }), row({ prenom: '   ' }), row({}), row({ prenom: ['x'] })], false);

    expect(names(recap)).toEqual(['Hérisson', 'Réponse n° 2', 'Réponse n° 3', 'Réponse n° 4']);
  });

  test('formulaire sans champ de pseudo : tous les répondants sont nommés par leur rang', () => {
    const structure = { sections: [{ id: 's', title: 'S', fields: [{ id: 'avis', label: 'Avis', type: 'text' }] }] };
    const recap = buildRecap(structure, [row({ avis: 'Bien', prenom: 'Intrus' })], false);

    expect(names(recap)).toEqual(['Réponse n° 1']);
    expect(recap.pseudo_field_id).toBeNull();
  });

  test('pseudos identiques à la casse et aux espaces près : distingués dans l\'ordre de création', () => {
    const rows = [row({ prenom: 'Hérisson', appareils: ['Mac'] }), row({ prenom: ' hérisson ', appareils: ['Mac'] }), row({ prenom: 'HÉRISSON' })];
    const recap = buildRecap(STRUCTURE, rows, false);

    expect(names(recap)).toEqual(['Hérisson', 'hérisson (2)', 'HÉRISSON (3)']);
    expect(findField(recap, 'appareils').options[0].respondents).toEqual(['Hérisson', 'hérisson (2)']);
  });

  test('un pseudo saisi « Hérisson (2) » ne se confond pas avec le suffixe d\'un doublon', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson (2)' }), row({ prenom: 'Hérisson' }), row({ prenom: 'Hérisson' })], false);

    expect(names(recap)).toEqual(['Hérisson (2)', 'Hérisson', 'Hérisson (3)']);
  });

  test('les suffixes ne changent pas quand on inclut les brouillons', () => {
    const rows = [row({ prenom: 'Hérisson' }, 'draft'), row({ prenom: 'Hérisson' })];

    expect(names(buildRecap(STRUCTURE, rows, false))).toEqual(names(buildRecap(STRUCTURE, rows, true)));
    expect(names(buildRecap(STRUCTURE, rows, false))).toEqual(['Hérisson', 'Hérisson (2)']);
  });

  test('pseudo trop long : coupé à la longueur maximale, suivi de points de suspension', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'a'.repeat(200) })], false);

    expect(names(recap)).toEqual(['a'.repeat(MAX_NAME_LENGTH) + '…']);
  });

  test('la coupe ne tranche pas un caractère hors du plan de base', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: '🦔'.repeat(60) })], false);

    expect(names(recap)).toEqual(['🦔'.repeat(MAX_NAME_LENGTH) + '…']);
  });

  test('deux pseudos longs identiques une fois coupés sont distingués', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'a'.repeat(50) + 'x' }), row({ prenom: 'a'.repeat(50) + 'y' })], false);

    expect(new Set(names(recap)).size).toBe(2);
  });
});

describe('buildRecap - champ du pseudo', () => {
  const structure = {
    sections: [{
      id: 's',
      title: 'S',
      fields: [
        { id: 'prenom', label: 'Prénom du contact', type: 'text' },
        { id: 'surnom', label: 'Un pseudo', type: 'text', generator: 'pseudo' }
      ]
    }]
  };

  test('le champ marqué generator: "pseudo" passe avant l\'identifiant « prenom »', () => {
    const recap = buildRecap(structure, [row({ prenom: 'Camille', surnom: 'Loutre vive' })], false);

    expect(names(recap)).toEqual(['Loutre vive']);
    expect(recap.pseudo_field_id).toBe('surnom');
  });

  test('pseudo généré vide : rang, sans repli sur « prenom »', () => {
    const recap = buildRecap(structure, [row({ prenom: 'Camille', surnom: '' })], false);

    expect(names(recap)).toEqual(['Réponse n° 1']);
  });
});

describe('buildRecap - questions conditionnelles', () => {
  const structure = {
    sections: [{
      id: 's',
      title: 'S',
      fields: [
        { id: 'prenom', label: 'Pseudo', type: 'text' },
        { id: 'referent', label: 'Référent ?', type: 'radio', options: ['Oui', 'Non'] },
        { id: 'nas', label: 'Un NAS ?', type: 'radio', options: ['Oui', 'Non'], show_if: { field: 'referent', includes: ['Oui'] } },
        { id: 'marque', label: 'Quelle marque ?', type: 'text', show_if: { field: 'nas', includes: ['Oui'] } }
      ]
    }]
  };
  const rows = [
    row({ prenom: 'Hérisson', referent: 'Oui', nas: 'Oui', marque: 'Synology' }),
    row({ prenom: 'Loutre', referent: 'Oui', nas: 'Non' }),
    row({ prenom: 'Lynx', referent: 'Non' }),
    row({ prenom: 'Triton', referent: 'Non', nas: 'Oui', marque: 'Reste d\'un ancien envoi' })
  ];
  const recap = buildRecap(structure, rows, false);

  test('question sans show_if : posée à tous', () => {
    const referent = findField(recap, 'referent');

    expect([referent.conditional, referent.asked_count, referent.not_asked]).toEqual([false, 4, []]);
  });

  test('question conditionnelle : décomptée sur les seuls répondants concernés', () => {
    const nas = findField(recap, 'nas');

    expect(nas.conditional).toBe(true);
    expect(nas.asked_count).toBe(2);
    expect(nas.not_asked).toEqual(['Lynx', 'Triton']);
    expect(nas.options.map(option => option.count)).toEqual([1, 1]);
  });

  test('une valeur restée sur une question non posée n\'est pas comptée', () => {
    expect(findField(recap, 'nas').options[0].respondents).toEqual(['Hérisson']);
    expect(findField(recap, 'marque').answers).toEqual([{ respondent: 'Hérisson', value: 'Synology' }]);
  });

  test('condition en chaîne : dépendre d\'une question non posée, c\'est ne pas être posée', () => {
    const marque = findField(recap, 'marque');

    expect(marque.asked_count).toBe(1);
    expect(marque.not_asked).toEqual(['Loutre', 'Lynx', 'Triton']);
  });
});

describe('buildRecap - valeurs inattendues dans un champ libre', () => {
  test('un tableau de chaînes est joint par des virgules', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson', remarque: ['Signal', 'Matrix'] })], false);

    expect(findField(recap, 'remarque').answers[0].value).toBe('Signal, Matrix');
  });

  test('un objet ou un tableau est montré en JSON, jamais « [object Object] »', () => {
    const recap = buildRecap(STRUCTURE, [row({ prenom: 'Hérisson', remarque: { a: 1 } }), row({ prenom: 'Loutre', remarque: ['x', { b: 2 }] })], false);

    expect(findField(recap, 'remarque').answers.map(answer => answer.value)).toEqual(['{"a":1}', '["x",{"b":2}]']);
  });
});

describe('buildRecap - brouillons et soumissions archivées', () => {
  const rows = [
    row({ prenom: 'Hérisson', appareils: ['Mac'] }),
    row({ prenom: 'Loutre', appareils: ['Windows'], remarque: 'En cours' }, 'draft'),
    row({ prenom: 'Blaireau', appareils: ['Linux'] }, 'validated'),
    row({ prenom: 'Fouine', appareils: ['Linux'] }, 'archived')
  ];

  test('par défaut les brouillons ne comptent pas, mais restent listés avec leur statut', () => {
    const recap = buildRecap(STRUCTURE, rows, false);

    expect(recap.counts).toEqual({ submitted: 2, draft: 1 });
    expect(recap.total).toBe(2);
    expect(findField(recap, 'appareils').options.map(option => option.count)).toEqual([1, 0, 1]);
    expect(findField(recap, 'remarque').answers).toEqual([]);
    expect(recap.respondents.map(({ name, status, included }) => [name, status, included])).toEqual([
      ['Hérisson', 'submitted', true],
      ['Loutre', 'draft', false],
      ['Blaireau', 'validated', true]
    ]);
  });

  test('brouillons inclus : ils entrent dans les décomptes', () => {
    const recap = buildRecap(STRUCTURE, rows, true);

    expect(recap.total).toBe(3);
    expect(findField(recap, 'appareils').options.map(option => option.count)).toEqual([1, 1, 1]);
    expect(findField(recap, 'remarque').answers).toEqual([{ respondent: 'Loutre', value: 'En cours' }]);
  });

  test('une soumission archivée ne sort nulle part', () => {
    const recap = buildRecap(STRUCTURE, rows, true);

    expect(JSON.stringify(recap)).not.toContain('Fouine');
  });

  test('archiver une soumission ne renumérote pas les suivantes', () => {
    const recap = buildRecap(STRUCTURE, [row({}, 'archived'), row({})], false);

    expect(names(recap)).toEqual(['Réponse n° 2']);
  });

  test('aucune soumission : compteurs à zéro, options à zéro', () => {
    const recap = buildRecap(STRUCTURE, [], false);

    expect(recap.counts).toEqual({ submitted: 0, draft: 0 });
    expect(recap.respondents).toEqual([]);
    expect(findField(recap, 'appareils').options.map(option => option.count)).toEqual([0, 0, 0]);
  });

  test('les réponses brutes d\'un répondant ne sortent pas dans la liste des répondants', () => {
    const recap = buildRecap(STRUCTURE, rows, false);

    expect(Object.keys(recap.respondents[0]).sort()).toEqual(['included', 'name', 'status', 'updated_at']);
  });
});
