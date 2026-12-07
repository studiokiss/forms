// Nom affiché d'un répondant dans le récap : le pseudo qu'il a saisi, sinon
// son rang. Le pseudo est une saisie libre d'un inconnu : il est rogné, borné
// en longueur, et deux pseudos identiques sont distingués par un suffixe.

const PSEUDO_GENERATOR = 'pseudo';
// Formulaires créés avant `generator` : le champ du pseudo se reconnaît à son identifiant.
const LEGACY_PSEUDO_FIELD_ID = 'prenom';
const MAX_NAME_LENGTH = 40;
const ELLIPSIS = '…';

// Identifiant du champ dont la réponse nomme le répondant, ou null.
function findPseudoFieldId(fields) {
  const generatedField = fields.find(field => field.generator === PSEUDO_GENERATOR);
  if (generatedField) return generatedField.id;
  return fields.some(field => field.id === LEGACY_PSEUDO_FIELD_ID) ? LEGACY_PSEUDO_FIELD_ID : null;
}

// Array.from découpe par caractère et non par unité UTF-16 : un emoji en
// limite de coupe n'est pas tranché en deux.
function truncate(text) {
  const characters = Array.from(text);
  if (characters.length <= MAX_NAME_LENGTH) return text;
  return characters.slice(0, MAX_NAME_LENGTH).join('').trimEnd() + ELLIPSIS;
}

function readPseudo(data, pseudoFieldId) {
  const pseudo = data[pseudoFieldId];
  if (typeof pseudo !== 'string') return '';
  return truncate(pseudo.normalize('NFC').trim().replace(/\s+/g, ' '));
}

function toComparisonKey(name) {
  return name.toLocaleLowerCase('fr');
}

// Premier « nom », « nom (2) », « nom (3) »… encore libre. La boucle couvre
// aussi le pseudo saisi tel quel sous la forme « Hérisson (2) ».
function pickFreeName(name, takenKeys) {
  let candidate = name;
  for (let occurrence = 2; takenKeys.has(toComparisonKey(candidate)); occurrence++) {
    candidate = `${name} (${occurrence})`;
  }
  takenKeys.add(toComparisonKey(candidate));
  return candidate;
}

// `submissions` : [{ rank, data }] dans l'ordre de création, ce qui rend les
// suffixes stables. Renvoie les noms dans le même ordre, tous distincts.
function nameRespondents(submissions, pseudoFieldId) {
  const takenKeys = new Set();
  return submissions.map(({ rank, data }) => {
    const pseudo = pseudoFieldId === null ? '' : readPseudo(data, pseudoFieldId);
    return pickFreeName(pseudo || `Réponse n° ${rank}`, takenKeys);
  });
}

// Pseudo saisi dans une soumission, rogné et borné ; '' si le formulaire n'a
// pas de champ pseudo ou s'il est resté vide.
function readSubmissionPseudo(structure, data) {
  const fields = (structure.sections || []).flatMap(section => section.fields || []);
  const pseudoFieldId = findPseudoFieldId(fields);
  return pseudoFieldId ? readPseudo(data, pseudoFieldId) : '';
}

module.exports = { MAX_NAME_LENGTH, findPseudoFieldId, nameRespondents, readSubmissionPseudo };
