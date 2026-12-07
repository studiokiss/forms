/**
 * Tests du compte rendu rédigé : participation, phrases par question,
 * points d'attention, questions conditionnelles, texte à copier.
 */

process.env.NODE_ENV = 'test';

const { buildRecap } = require('../services/recap');
const { buildSummary, IGNORANCE_OR_NEGATION_PREFIXES, ATTENTION_MIN_SHARE } = require('../services/recap-summary');

const STRUCTURE = {
  title: 'Questionnaire',
  sections: [
    {
      id: 'appareils',
      title: 'Vos appareils',
      fields: [
        { id: 'pseudo', label: 'Votre pseudo', type: 'text', generator: 'pseudo' },
        { id: 'appareils', label: 'Quels appareils ?', type: 'checkbox', options: ['Mac', 'Windows', 'Linux'] },
        { id: 'chiffre', label: 'Votre disque est-il chiffré ?', type: 'radio', options: ['Oui', 'Non', 'Je ne sais pas'] },
        { id: 'sauvegarde', label: 'Faites-vous des sauvegardes ?', type: 'radio', options: ['Oui', 'Non'] }
      ]
    },
    {
      id: 'referente',
      title: 'Pour la personne référente',
      fields: [
        { id: 'est_referente', label: 'Êtes-vous référente ?', type: 'radio', options: ['Non', 'Oui'] },
        {
          id: 'assurance', label: 'L\'association est-elle assurée ?', type: 'radio',
          options: ['Oui', 'Aucune idée', 'Aucune assurance'],
          show_if: { field: 'est_referente', includes: ['Oui'] }
        },
        { id: 'remarque', label: 'Une remarque ?', type: 'textarea' },
        { id: 'autre', label: 'Autre chose ?', type: 'textarea' }
      ]
    }
  ]
};

function row(data, status = 'submitted', updatedAt = '2026-12-07 10:00:00') {
  return { data: JSON.stringify(data), status, updated_at: updatedAt };
}

const ROWS = [
  row({ pseudo: 'Hérisson', appareils: ['Mac', 'Windows'], chiffre: 'Je ne sais pas', sauvegarde: 'Oui', est_referente: 'Oui', assurance: 'Aucune assurance', remarque: 'Rien' }, 'submitted', '2026-12-05 08:30:00'),
  row({ pseudo: 'Loutre', appareils: ['Mac'], chiffre: 'Je ne sais pas', sauvegarde: 'Oui', est_referente: 'Non' }, 'validated', '2026-12-06 17:05:00'),
  row({ pseudo: 'Blaireau', appareils: ['Mac'], chiffre: 'Non', sauvegarde: 'Oui', est_referente: 'Non', remarque: 'Une question' }, 'submitted', '2026-12-04 09:00:00'),
  row({ pseudo: 'Gentiane', appareils: ['Linux'] }, 'draft', '2026-12-07 23:00:00')
];

function summarize(rows = ROWS, includeDrafts = false) {
  return buildSummary('Questionnaire', buildRecap(STRUCTURE, rows, includeDrafts));
}

function findQuestion(summary, questionId) {
  return summary.sections.flatMap(section => section.questions).find(question => question.id === questionId);
}

describe('buildSummary - participation', () => {
  test('réponses envoyées, brouillons et date de la dernière réponse envoyée, à l\'heure de Paris', () => {
    const { participation } = summarize();

    expect(participation).toMatchObject({ submitted: 3, draft: 1, last_sent_at: '2026-12-06 17:05:00' });
    expect(participation.sentences).toEqual([
      '3 personnes ont envoyé leurs réponses.',
      '1 autre a commencé sans envoyer.',
      'Dernière réponse envoyée le 6 décembre 2026 à 18:05.'
    ]);
  });

  test('aucune réponse envoyée : pas de date', () => {
    const { participation } = summarize([ROWS[3]]);

    expect(participation.last_sent_at).toBeNull();
    expect(participation.sentences).toEqual(['Personne n\'a encore envoyé ses réponses.', '1 autre a commencé sans envoyer.']);
  });
});

describe('buildSummary - phrases par question', () => {
  const summary = summarize();

  test('la question du pseudo n\'est pas reprise', () => {
    expect(findQuestion(summary, 'pseudo')).toBeUndefined();
  });

  test('option en tête en «\u00a0n sur N\u00a0» avec les pseudos', () => {
    expect(findQuestion(summary, 'est_referente').sentences).toEqual(['«\u00a0Non\u00a0» arrive en tête : 2 sur 3 (Loutre, Blaireau).']);
  });

  test('choix multiple unanime, option jamais choisie citée', () => {
    expect(findQuestion(summary, 'appareils')).toMatchObject({
      kind: 'multiple',
      sentences: ['Tout le monde a choisi «\u00a0Mac\u00a0» : 3 sur 3.', 'Personne n\'a choisi «\u00a0Linux\u00a0».']
    });
  });

  test('choix unique unanime : dit sans liste de pseudos', () => {
    expect(findQuestion(summary, 'sauvegarde')).toMatchObject({
      kind: 'single',
      sentences: ['Tout le monde a choisi «\u00a0Oui\u00a0» : 3 sur 3.', 'Personne n\'a choisi «\u00a0Non\u00a0».']
    });
  });

  test('égalité en tête : les options sont citées ensemble', () => {
    const tied = summarize([ROWS[0], ROWS[2]]);

    expect(findQuestion(tied, 'chiffre').sentences[0]).toBe('«\u00a0Non\u00a0» et «\u00a0Je ne sais pas\u00a0» arrivent à égalité : 1 sur 2 chacune.');
  });

  test('question conditionnelle : parts rapportées aux seules personnes concernées', () => {
    expect(findQuestion(summary, 'assurance').sentences).toEqual([
      'Question conditionnelle, posée à 1 personne sur 3.',
      '«\u00a0Aucune assurance\u00a0» arrive en tête : 1 sur 1 (Hérisson).',
      'Personne n\'a choisi «\u00a0Oui\u00a0» et «\u00a0Aucune idée\u00a0».'
    ]);
  });

  test('question conditionnelle posée à personne : une seule phrase', () => {
    const nobody = summarize([ROWS[1], ROWS[2]]);

    expect(findQuestion(nobody, 'assurance').sentences).toEqual(['Question conditionnelle, posée à personne.']);
  });

  test('réponses libres : seulement leur nombre', () => {
    expect(findQuestion(summary, 'remarque')).toMatchObject({ kind: 'free', sentences: ['2 réponses libres.'] });
  });

  test('question sans aucune réponse', () => {
    expect(findQuestion(summary, 'autre').sentences).toEqual(['Aucune réponse.']);
    expect(findQuestion(summarize([row({ pseudo: 'Seule' })]), 'chiffre').sentences).toEqual(['Aucune réponse.']);
  });

  test('plus de trois options jamais choisies : comptées, pas citées', () => {
    const structure = { sections: [{ id: 's', title: 'S', fields: [
      { id: 'outil', label: 'Quel outil ?', type: 'radio', options: ['A', 'B', 'C', 'D', 'E'] }
    ] }] };
    const summary = buildSummary('T', buildRecap(structure, [row({ outil: 'A' })], false));

    expect(findQuestion(summary, 'outil').sentences[1]).toBe('4 options sur 5 n\'ont été choisies par personne.');
  });
});

describe('buildSummary - points d\'attention', () => {
  test('la liste des libellés d\'ignorance ou de négation est nommée', () => {
    expect(IGNORANCE_OR_NEGATION_PREFIXES).toEqual(['Je ne sais pas', 'Non', 'Aucun', 'Aucune', 'Autre, ou je ne sais pas']);
    expect(ATTENTION_MIN_SHARE).toBe(0.4);
  });

  test('triés par part décroissante, rapportés aux personnes concernées, avec les pseudos', () => {
    expect(summarize().attention).toEqual([
      { field_id: 'assurance', label: 'L\'association est-elle assurée ?', option: 'Aucune assurance', count: 1, asked_count: 1, respondents: ['Hérisson'] },
      { field_id: 'chiffre', label: 'Votre disque est-il chiffré ?', option: 'Je ne sais pas', count: 2, asked_count: 3, respondents: ['Hérisson', 'Loutre'] },
      { field_id: 'est_referente', label: 'Êtes-vous référente ?', option: 'Non', count: 2, asked_count: 3, respondents: ['Loutre', 'Blaireau'] }
    ]);
  });

  test('sous le seuil, ou libellé qui ne fait que commencer par les mêmes lettres : pas signalé', () => {
    const attention = summarize().attention;

    expect(attention.some(point => point.field_id === 'chiffre' && point.option === 'Non')).toBe(false);
    expect(attention.some(point => point.option === 'Aucune idée')).toBe(false);

    const structure = { sections: [{ id: 's', title: 'S', fields: [
      { id: 'pays', label: 'Où ?', type: 'radio', options: ['Nonante', 'Non, jamais'] }
    ] }] };
    const rows = [row({ pays: 'Nonante' }), row({ pays: 'Non, jamais' })];
    expect(buildSummary('T', buildRecap(structure, rows, false)).attention.map(point => point.option)).toEqual(['Non, jamais']);
  });
});

describe('buildSummary - texte à copier', () => {
  test('titre, participation, points d\'attention puis questions par section, sans balise', () => {
    const lines = summarize().text.split('\n');

    expect(lines.slice(0, 5)).toEqual([
      'Questionnaire',
      '',
      '3 personnes ont envoyé leurs réponses.',
      '1 autre a commencé sans envoyer.',
      'Dernière réponse envoyée le 6 décembre 2026 à 18:05.'
    ]);
    expect(lines).toContain('Points d\'attention');
    expect(lines).toContain('- Votre disque est-il chiffré ? 2 sur 3 répondent «\u00a0Je ne sais pas\u00a0» : Hérisson, Loutre.');
    expect(lines).toContain('Vos appareils');
    expect(lines).toContain('- Quels appareils ? Tout le monde a choisi «\u00a0Mac\u00a0» : 3 sur 3. Personne n\'a choisi «\u00a0Linux\u00a0».');
  });

  test('sans point d\'attention : le bloc est absent', () => {
    const structure = { sections: [{ id: 's', title: 'S', fields: [{ id: 'note', label: 'Note', type: 'textarea' }] }] };

    expect(buildSummary('T', buildRecap(structure, [row({ note: 'x' })], false)).text).not.toContain('Points d\'attention');
  });
});
