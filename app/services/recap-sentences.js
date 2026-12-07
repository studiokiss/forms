// Phrases du compte rendu pour une question du récap. Les parts sont toujours
// dites « n sur N » : avec une dizaine de répondants, un pourcentage trompe.

// Au-delà, les options que personne n'a choisies sont comptées, pas citées.
const MAX_UNCHOSEN_OPTIONS_NAMED = 3;

// Espaces insécables : un guillemet ne reste jamais seul en bout de ligne.
function quote(label) {
  return `«\u00a0${label}\u00a0»`;
}

function formatShare(count, total) {
  return `${count} sur ${total}`;
}

function joinList(items) {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

function describeConcerned(field, total) {
  if (field.asked_count === 0) return 'Question conditionnelle, posée à personne.';
  const persons = field.asked_count > 1 ? 'personnes' : 'personne';
  return `Question conditionnelle, posée à ${field.asked_count} ${persons} sur ${total}.`;
}

function describeTopOptions(field) {
  const topCount = Math.max(...field.options.map(option => option.count));
  const top = field.options.filter(option => option.count === topCount);
  const share = formatShare(topCount, field.asked_count);

  if (top.length > 1) {
    return `${joinList(top.map(option => quote(option.label)))} arrivent à égalité : ${share} chacune.`;
  }
  if (topCount === field.asked_count && field.asked_count > 1) {
    return `Tout le monde a choisi ${quote(top[0].label)} : ${share}.`;
  }
  return `${quote(top[0].label)} arrive en tête : ${share} (${top[0].respondents.join(', ')}).`;
}

function describeUnchosenOptions(field) {
  const unchosen = field.options.filter(option => option.count === 0);
  if (unchosen.length === 0) return [];
  if (unchosen.length > MAX_UNCHOSEN_OPTIONS_NAMED) {
    return [`${unchosen.length} options sur ${field.options.length} n'ont été choisies par personne.`];
  }
  return [`Personne n'a choisi ${joinList(unchosen.map(option => quote(option.label)))}.`];
}

function describeChoiceQuestion(field) {
  const hasAnswer = field.options.some(option => option.count > 0);
  const strayCount = (field.others || []).reduce((total, other) => total + other.count, 0);
  if (!hasAnswer && strayCount > 0) {
    return [`${strayCount} ${strayCount > 1 ? 'réponses ne correspondent' : 'réponse ne correspond'} plus aux options actuelles.`];
  }
  if (!hasAnswer) return ['Aucune réponse.'];
  return [describeTopOptions(field), ...describeUnchosenOptions(field)];
}

function describeFreeQuestion(field) {
  if (field.answers.length === 0) return ['Aucune réponse.'];
  return [field.answers.length > 1 ? `${field.answers.length} réponses libres.` : '1 réponse libre.'];
}

// `field` : question du récap (services/recap.js). `total` : répondants pris en compte.
function describeQuestion(field, total) {
  const concerned = field.conditional ? [describeConcerned(field, total)] : [];
  if (field.asked_count === 0) return concerned;
  const answers = Array.isArray(field.options) ? describeChoiceQuestion(field) : describeFreeQuestion(field);
  return [...concerned, ...answers];
}

module.exports = { describeQuestion, formatShare, quote, MAX_UNCHOSEN_OPTIONS_NAMED };
