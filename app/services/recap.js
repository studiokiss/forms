const db = require('../database');
const { findPseudoFieldId, nameRespondents } = require('./respondent-names');
const { listUnaskedFieldIds } = require('./show-if');

const CHOICE_FIELD_TYPES = ['checkbox', 'radio', 'select'];
const SENT_STATUSES = ['submitted', 'validated'];
const DRAFT_STATUS = 'draft';
// Une soumission archivée a été mise de côté par l'admin : elle ne sort pas
// dans le récap, mais garde son rang pour que les autres ne soient pas renumérotées.
const ARCHIVED_STATUS = 'archived';

function listSections(structure) {
  return Array.isArray(structure.sections) ? structure.sections : [];
}

function listSectionFields(section) {
  return Array.isArray(section.fields) ? section.fields : [];
}

// `rows` : soumissions du formulaire dans l'ordre de création.
function toRespondents(rows, fields, includeDrafts) {
  const submissions = rows
    .map((row, index) => ({ rank: index + 1, status: row.status, updated_at: row.updated_at, data: JSON.parse(row.data) }))
    .filter(submission => submission.status !== ARCHIVED_STATUS);
  const names = nameRespondents(submissions, findPseudoFieldId(fields));

  return submissions.map((submission, index) => ({
    name: names[index],
    status: submission.status,
    updated_at: submission.updated_at,
    included: includeDrafts || SENT_STATUSES.includes(submission.status),
    data: submission.data,
    unaskedFieldIds: listUnaskedFieldIds(fields, submission.data)
  }));
}

function listChosenOptions(value) {
  const values = Array.isArray(value) ? value : [value];
  return [...new Set(values.filter(option => typeof option === 'string' && option !== ''))];
}

function recapChoiceField(field, respondents) {
  const options = Array.isArray(field.options) ? field.options : [];
  const namesByOption = new Map(options.map(option => [option, []]));

  for (const respondent of respondents) {
    for (const option of listChosenOptions(respondent.data[field.id])) {
      if (!namesByOption.has(option)) namesByOption.set(option, []);
      namesByOption.get(option).push(respondent.name);
    }
  }

  const tallies = [...namesByOption].map(([label, names]) => ({ label, count: names.length, respondents: names }));
  return {
    options: tallies.filter(tally => options.includes(tally.label)),
    others: tallies.filter(tally => !options.includes(tally.label))
  };
}

// Une soumission publique peut porter n'importe quel JSON : un objet est
// montré tel quel plutôt qu'en « [object Object] ».
function toAnswerText(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value) && value.every(item => typeof item === 'string')) return value.join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).trim();
}

function recapFreeField(field, respondents) {
  const answers = respondents
    .map(respondent => ({ respondent: respondent.name, value: toAnswerText(respondent.data[field.id]) }))
    .filter(answer => answer.value !== '');
  return { answers };
}

// Une question conditionnelle (show_if) n'est décomptée que sur les répondants
// à qui elle a été posée ; les autres sortent dans `not_asked`.
function recapField(field, respondents) {
  const asked = respondents.filter(respondent => !respondent.unaskedFieldIds.has(field.id));
  const tally = CHOICE_FIELD_TYPES.includes(field.type)
    ? recapChoiceField(field, asked)
    : recapFreeField(field, asked);
  return {
    id: field.id,
    label: field.label,
    type: field.type,
    conditional: Boolean(field.show_if),
    asked_count: asked.length,
    not_asked: respondents.filter(respondent => !asked.includes(respondent)).map(respondent => respondent.name),
    ...tally
  };
}

function countByStatuses(respondents, statuses) {
  return respondents.filter(respondent => statuses.includes(respondent.status)).length;
}

// Récap d'un formulaire à partir de sa structure et de ses soumissions
// ({ data, status, updated_at }, dans l'ordre de création). Les décomptes par
// question ne portent que sur les répondants `included`.
function buildRecap(structure, rows, includeDrafts) {
  const sections = listSections(structure);
  const fields = sections.flatMap(listSectionFields);
  const respondents = toRespondents(rows, fields, includeDrafts);
  const included = respondents.filter(respondent => respondent.included);

  return {
    include_drafts: includeDrafts,
    counts: {
      submitted: countByStatuses(respondents, SENT_STATUSES),
      draft: countByStatuses(respondents, [DRAFT_STATUS])
    },
    total: included.length,
    pseudo_field_id: findPseudoFieldId(fields),
    respondents: respondents.map(({ name, status, updated_at, included: isIncluded }) => ({
      name, status, updated_at, included: isIncluded
    })),
    sections: sections.map(section => ({
      id: section.id,
      title: section.title,
      fields: listSectionFields(section).map(field => recapField(field, included))
    }))
  };
}

// Ni le jeton ni l'identifiant des soumissions ne sont lus : ils ne peuvent
// pas sortir dans le récap.
function findFormRecap(formId, includeDrafts) {
  const form = db.prepare('SELECT id, title, structure FROM forms WHERE id = ?').get(formId);
  if (!form) return null;

  const rows = db.prepare('SELECT data, status, updated_at FROM submissions WHERE form_id = ? ORDER BY id ASC').all(formId);
  return {
    form: { id: form.id, title: form.title },
    ...buildRecap(JSON.parse(form.structure), rows, includeDrafts)
  };
}

// Tous les formulaires, ceux d'un projet d'abord (regroupés par projet, dans
// l'ordre de position), avec leur nombre de soumissions envoyées.
function listRecapForms() {
  const sentPlaceholders = SENT_STATUSES.map(() => '?').join(', ');
  return db.prepare(`
    SELECT f.id, f.title, f.project_id, p.name AS project_name,
      (SELECT COUNT(*) FROM submissions s WHERE s.form_id = f.id AND s.status IN (${sentPlaceholders})) AS submitted_count
    FROM forms f
    LEFT JOIN projects p ON p.id = f.project_id
    ORDER BY p.id IS NULL, p.name COLLATE NOCASE, p.id, f.position, f.id
  `).all(...SENT_STATUSES);
}

module.exports = { buildRecap, findFormRecap, listRecapForms };
