// Les réponses d'un formulaire public arrivent sans authentification : leur
// forme est bornée ici, avant tout stockage. Une réponse est un texte, un
// nombre, un booléen, ou une liste de textes (cases à cocher).
const MAX_ANSWERS_BYTES = 100 * 1024;
const MAX_ANSWER_COUNT = 300;
const MAX_KEY_LENGTH = 100;
const MAX_TEXT_LENGTH = 20000;
const MAX_CHOICE_COUNT = 100;
const MAX_CHOICE_LENGTH = 500;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isScalarAnswer(value) {
  if (value === null || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'string' && value.length <= MAX_TEXT_LENGTH;
}

function isChoiceList(value) {
  return Array.isArray(value)
    && value.length <= MAX_CHOICE_COUNT
    && value.every(choice => typeof choice === 'string' && choice.length <= MAX_CHOICE_LENGTH);
}

// Renvoie un message d'erreur, ou null si les réponses sont acceptables.
function findAnswersError(answers) {
  if (!isPlainObject(answers)) return 'Données invalides';

  const entries = Object.entries(answers);
  if (entries.length > MAX_ANSWER_COUNT) return 'Trop de réponses';

  for (const [key, value] of entries) {
    if (key.length > MAX_KEY_LENGTH) return 'Identifiant de champ trop long';
    if (!isScalarAnswer(value) && !isChoiceList(value)) return `Réponse invalide pour le champ « ${key.slice(0, MAX_KEY_LENGTH)} »`;
  }

  if (Buffer.byteLength(JSON.stringify(answers)) > MAX_ANSWERS_BYTES) return 'Réponses trop volumineuses';
  return null;
}

module.exports = { findAnswersError, MAX_ANSWERS_BYTES, MAX_TEXT_LENGTH, MAX_CHOICE_COUNT };
