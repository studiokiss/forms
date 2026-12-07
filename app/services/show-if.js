// Savoir à quel répondant une question a été posée. Même règle que
// public/js/form-conditions.js : les champs sont lus dans l'ordre, et un champ
// qui dépend d'un champ lui-même masqué est masqué à son tour.

function isRuleMet(rule, answers) {
  const answer = answers[rule.field];
  const chosenOptions = Array.isArray(answer) ? answer : [answer];
  return rule.includes.some(option => chosenOptions.includes(option));
}

// Identifiants des champs que show_if masquait au répondant qui a donné `data`.
function listUnaskedFieldIds(fields, data) {
  const answers = { ...data };
  const unaskedFieldIds = new Set();
  for (const field of fields) {
    if (!field.show_if || isRuleMet(field.show_if, answers)) continue;
    unaskedFieldIds.add(field.id);
    delete answers[field.id];
  }
  return unaskedFieldIds;
}

module.exports = { listUnaskedFieldIds };
