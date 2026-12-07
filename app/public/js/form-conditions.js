// Affichage conditionnel des champs, partagé par /f/ et /p/.
// show_if : { field, includes } — le champ n'est affiché que si la réponse du
// champ désigné contient au moins une des options listées.
//
// Masquer un champ ne touche ni à sa saisie ni à l'état local : il retrouve sa
// valeur s'il réapparaît. Seule la copie envoyée au serveur en est privée.

function findFieldElement(container, fieldId) {
    return container.querySelector(`.field[data-field-id="${CSS.escape(fieldId)}"]`);
}

// L'ancienne forme condition : { field, value }, posée par l'éditeur de
// l'admin, se lit comme un show_if à une seule option.
function readShowRule(field) {
    if (field.show_if) return field.show_if;
    if (field.condition) return { field: field.condition.field, includes: [field.condition.value] };
    return null;
}

function isFieldShown(field, data) {
    const rule = readShowRule(field);
    if (!rule) return true;
    const answer = data[rule.field];
    const chosenOptions = Array.isArray(answer) ? answer : [answer];
    return rule.includes.some(option => chosenOptions.includes(option));
}

// Parcourt les champs dans l'ordre : un champ qui dépend d'un champ lui-même
// masqué par show_if est masqué à son tour. Renvoie les identifiants masqués
// et `sent`, la copie de `data` à envoyer au serveur.
// Un champ masqué par l'ancienne `condition` reste envoyé, comme avant : des
// réponses existent déjà sur ces champs et ne doivent pas disparaître.
function evaluateFieldVisibility(sections, data) {
    const sent = { ...data };
    const hiddenFieldIds = new Set();
    sections.forEach(section => section.fields.forEach(field => {
        if (isFieldShown(field, sent)) return;
        hiddenFieldIds.add(field.id);
        if (field.show_if) delete sent[field.id];
    }));
    return { hiddenFieldIds, sent };
}

function keepShownAnswers(sections, data) {
    return evaluateFieldVisibility(sections, data).sent;
}

// Indices des sections qui gardent au moins un champ affiché.
function listOpenSectionIndexes(sections, data) {
    const { hiddenFieldIds } = evaluateFieldVisibility(sections, data);
    return sections.flatMap((section, index) => (section.fields.some(field => !hiddenFieldIds.has(field.id)) ? [index] : []));
}

function applyFieldVisibility(container, sections, data) {
    const { hiddenFieldIds } = evaluateFieldVisibility(sections, data);
    sections.forEach(section => section.fields.forEach(field => {
        findFieldElement(container, field.id).classList.toggle('hidden', hiddenFieldIds.has(field.id));
    }));
}
