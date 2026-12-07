// Règles portées par les champs d'un formulaire et saisies par l'API admin.
//
// show_if : { field, includes } — un champ n'est affiché que si la réponse du
// champ désigné contient au moins une des options listées. Le champ désigné
// est un champ à options placé avant : l'affichage s'évalue en une seule
// passe, dans l'ordre, et une option inconnue ne masque pas le champ à jamais.
//
// generator : "pseudo" — un champ texte propose un bouton qui le remplit d'un
// pseudo tiré au hasard dans le navigateur.

const CHOICE_FIELD_TYPES = ['select', 'radio', 'checkbox'];
const GENERATORS = ['pseudo'];
const GENERATOR_FIELD_TYPE = 'text';
const INVALID_STRUCTURE_ERROR = 'Structure de formulaire invalide';

function parseStructure(structure) {
  if (typeof structure !== 'string') return structure;
  try {
    return JSON.parse(structure);
  } catch (error) {
    return null;
  }
}

function listFields(structure) {
  const sections = Array.isArray(structure.sections) ? structure.sections : [];
  return sections
    .flatMap(section => (section && Array.isArray(section.fields) ? section.fields : []))
    .filter(field => field && typeof field === 'object');
}

function findShowIfError(field, previousFields) {
  if (field.show_if == null) return null;
  const rule = field.show_if;
  const subject = `show_if du champ « ${field.id} »`;

  if (typeof rule !== 'object' || Array.isArray(rule)) {
    return `${subject} : un objet { field, includes } est attendu`;
  }
  const source = typeof rule.field === 'string' ? previousFields.get(rule.field) : undefined;
  if (!source) {
    return `${subject} : « field » doit désigner un champ placé avant lui`;
  }
  if (!CHOICE_FIELD_TYPES.includes(source.type)) {
    return `${subject} : le champ « ${source.id} » doit être de type select, radio ou checkbox`;
  }
  const { includes } = rule;
  if (!Array.isArray(includes) || includes.length === 0 || includes.some(option => typeof option !== 'string')) {
    return `${subject} : « includes » doit être un tableau non vide de chaînes`;
  }
  const sourceOptions = Array.isArray(source.options) ? source.options : [];
  const unknownOption = includes.find(option => !sourceOptions.includes(option));
  if (unknownOption !== undefined) {
    return `${subject} : « ${unknownOption} » n'est pas une option du champ « ${source.id} »`;
  }
  return null;
}

function findGeneratorError(field) {
  if (field.generator == null) return null;
  const subject = `generator du champ « ${field.id} »`;

  if (!GENERATORS.includes(field.generator)) {
    return `${subject} : seule la valeur "pseudo" est acceptée`;
  }
  if (field.type !== GENERATOR_FIELD_TYPE) {
    return `${subject} : réservé aux champs de type text`;
  }
  return null;
}

// Renvoie le message de la première règle de champ invalide, ou null.
// La structure arrive en objet ou en chaîne JSON, comme l'API admin l'accepte.
function findStructureError(structure) {
  const parsed = parseStructure(structure);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return INVALID_STRUCTURE_ERROR;
  }

  const previousFields = new Map();
  for (const field of listFields(parsed)) {
    const error = findShowIfError(field, previousFields) || findGeneratorError(field);
    if (error) return error;
    previousFields.set(field.id, field);
  }
  return null;
}

module.exports = { findStructureError };
