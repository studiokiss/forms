// Compte rendu rédigé d'un récap : des phrases courtes tirées des décomptes,
// par règles fixes. Aucune interprétation au-delà des chiffres.

const { describeQuestion, formatShare, quote } = require('./recap-sentences');

const MULTIPLE_CHOICE_TYPE = 'checkbox';
const SENT_STATUSES = ['submitted', 'validated'];
const DISPLAY_TIME_ZONE = 'Europe/Paris';

// Libellés d'option qui disent l'ignorance ou l'absence. Une option compte si
// son libellé est l'une de ces entrées ou commence par elle, suivie d'autre
// chose qu'une lettre ou un trait d'union (« Non » ne retient ni « Nonante »
// ni « Non-binaire », « Aucun » ne retient pas « Aucune », listé à part).
const IGNORANCE_OR_NEGATION_PREFIXES = ['Je ne sais pas', 'Non', 'Aucun', 'Aucune', 'Autre, ou je ne sais pas'];
// Part des personnes concernées à partir de laquelle une telle réponse est signalée.
const ATTENTION_MIN_SHARE = 0.4;

function saysIgnoranceOrNegation(label) {
  return IGNORANCE_OR_NEGATION_PREFIXES.some(prefix => (
    label.startsWith(prefix) && !/^[\p{L}-]/u.test(label.slice(prefix.length))
  ));
}

function isChoiceQuestion(field) {
  return Array.isArray(field.options);
}

function toQuestionKind(field) {
  if (!isChoiceQuestion(field)) return 'free';
  return field.type === MULTIPLE_CHOICE_TYPE ? 'multiple' : 'single';
}

function listAttentionPoints(questions) {
  return questions
    .filter(field => isChoiceQuestion(field) && field.asked_count > 0)
    .flatMap(field => field.options
      .filter(option => saysIgnoranceOrNegation(option.label) && option.count / field.asked_count >= ATTENTION_MIN_SHARE)
      .map(option => ({
        field_id: field.id,
        label: field.label,
        option: option.label,
        count: option.count,
        asked_count: field.asked_count,
        respondents: option.respondents
      })))
    .sort((a, b) => (b.count / b.asked_count) - (a.count / a.asked_count) || b.count - a.count);
}

// SQLite enregistre les dates en UTC, sans fuseau.
function formatDate(sqliteUtcDate) {
  const date = new Date(`${sqliteUtcDate.replace(' ', 'T')}Z`);
  return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: DISPLAY_TIME_ZONE }).format(date);
}

function findLastSentDate(respondents) {
  const dates = respondents
    .filter(respondent => SENT_STATUSES.includes(respondent.status))
    .map(respondent => respondent.updated_at)
    .sort();
  return dates.length === 0 ? null : dates[dates.length - 1];
}

function describeParticipation(counts, lastSentDate) {
  const sentences = [];
  if (counts.submitted === 0) sentences.push('Personne n\'a encore envoyé ses réponses.');
  if (counts.submitted === 1) sentences.push('1 personne a envoyé ses réponses.');
  if (counts.submitted > 1) sentences.push(`${counts.submitted} personnes ont envoyé leurs réponses.`);
  if (counts.draft === 1) sentences.push('1 autre a commencé sans envoyer.');
  if (counts.draft > 1) sentences.push(`${counts.draft} autres ont commencé sans envoyer.`);
  if (lastSentDate) sentences.push(`Dernière réponse envoyée le ${formatDate(lastSentDate)}.`);
  return sentences;
}

function describeAttentionPoint(point) {
  return `${point.label} ${formatShare(point.count, point.asked_count)} ${point.count > 1 ? 'répondent' : 'répond'} ${quote(point.option)} : ${point.respondents.join(', ')}.`;
}

function toPlainText(title, summary) {
  const lines = [title, '', ...summary.participation.sentences];
  if (summary.attention.length > 0) {
    lines.push('', 'Points d\'attention', ...summary.attention.map(point => `- ${describeAttentionPoint(point)}`));
  }
  summary.sections.forEach(section => {
    lines.push('', section.title);
    section.questions.forEach(question => lines.push(`- ${question.label} ${question.sentences.join(' ')}`));
  });
  return lines.join('\n');
}

// `recap` : résultat de buildRecap. Renvoie la participation, les points
// d'attention triés par part décroissante, une suite de phrases par question
// et le tout en texte brut.
function buildSummary(title, recap) {
  const sections = recap.sections
    .map(section => ({ ...section, fields: section.fields.filter(field => field.id !== recap.pseudo_field_id) }))
    .filter(section => section.fields.length > 0);
  const lastSentDate = findLastSentDate(recap.respondents);

  const summary = {
    participation: {
      submitted: recap.counts.submitted,
      draft: recap.counts.draft,
      last_sent_at: lastSentDate,
      sentences: describeParticipation(recap.counts, lastSentDate)
    },
    attention: listAttentionPoints(sections.flatMap(section => section.fields)),
    sections: sections.map(section => ({
      id: section.id,
      title: section.title,
      questions: section.fields.map(field => ({
        id: field.id,
        label: field.label,
        kind: toQuestionKind(field),
        sentences: describeQuestion(field, recap.total)
      }))
    }))
  };
  return { ...summary, text: toPlainText(title, summary) };
}

module.exports = { buildSummary, IGNORANCE_OR_NEGATION_PREFIXES, ATTENTION_MIN_SHARE };
