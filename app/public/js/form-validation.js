// Réponses manquantes ou mal formées de /f/. Le formulaire est en novalidate :
// la bulle native est fugace et ne s'affiche pas sur un champ masqué (étape
// précédente, champ conditionnel). Chaque champ affiché est vérifié ici et son
// problème écrit sous lui, tant qu'il n'est pas réglé.

const MISSING_ANSWER_MESSAGES = {
    text: 'Remplissez ce champ pour continuer.',
    email: 'Indiquez une adresse e-mail pour continuer.',
    tel: 'Indiquez un numéro de téléphone pour continuer.',
    date: 'Indiquez une date pour continuer.',
    textarea: 'Écrivez une réponse pour continuer.',
    select: 'Choisissez une réponse pour continuer.',
    radio: 'Choisissez une réponse pour continuer.',
    checkbox: 'Cochez au moins une option pour continuer.'
};
const PSEUDO_MISSING_MESSAGE = 'Indiquez un pseudo pour continuer, ou cliquez sur « Proposer un pseudo ».';
const PROBLEM_MISSING = 'missing';
const PROBLEM_FORMAT = 'format';
const SCOPE_STEP = 'dans cette partie';
const SCOPE_FORM = 'dans ce formulaire';
const ERROR_ID_SUFFIX = '-error';

// ---- Calculs, sans DOM ----

function describeMissingAnswer(field) {
    return field.generator === 'pseudo' ? PSEUDO_MISSING_MESSAGE : MISSING_ANSWER_MESSAGES[field.type];
}

function isAnswerMissing(field, value) {
    if (!field.required) return false;
    if (Array.isArray(value)) return value.length === 0;
    return value === undefined || value === null || String(value).trim() === '';
}

// Champs obligatoires de `sections` restés sans réponse, hors champs masqués.
function listMissingFields(sections, data, hiddenFieldIds) {
    return sections
        .flatMap(section => section.fields)
        .filter(field => !hiddenFieldIds.has(field.id) && isAnswerMissing(field, data[field.id]));
}

function describeProblemCount(missingCount, formatCount, scope) {
    const parts = [];
    if (missingCount === 1) parts.push('Il manque 1 réponse');
    if (missingCount > 1) parts.push(`Il manque ${missingCount} réponses`);
    if (formatCount === 1) parts.push(`${parts.length ? '1' : 'Il y a 1'} réponse à corriger`);
    if (formatCount > 1) parts.push(`${parts.length ? formatCount : `Il y a ${formatCount}`} réponses à corriger`);
    return `${parts.join(' et ')} ${scope}.`;
}

// ---- Lecture et affichage ----

function listFieldInputs(fieldElement) {
    return Array.from(fieldElement.querySelectorAll('input, select, textarea'));
}

// Saisie refusée par le navigateur pour son format (adresse e-mail, date) :
// son propre message est repris tel quel, dans la langue du navigateur.
function findFormatMessage(fieldElement) {
    const input = listFieldInputs(fieldElement).find(candidate => !candidate.validity.valid && !candidate.validity.valueMissing);
    return input ? input.validationMessage : null;
}

// Problèmes des champs affichés de `sections` : [{ field, kind, message }].
function listFieldProblems(container, sections, data, hiddenFieldIds) {
    const missingIds = new Set(listMissingFields(sections, data, hiddenFieldIds).map(field => field.id));
    return sections
        .flatMap(section => section.fields)
        .filter(field => !hiddenFieldIds.has(field.id))
        .flatMap(field => {
            if (missingIds.has(field.id)) return [{ field, kind: PROBLEM_MISSING, message: describeMissingAnswer(field) }];
            const formatMessage = findFormatMessage(findFieldElement(container, field.id));
            return formatMessage ? [{ field, kind: PROBLEM_FORMAT, message: formatMessage }] : [];
        });
}

function markField(fieldElement, field, message) {
    const errorId = field.id + ERROR_ID_SUFFIX;
    let error = fieldElement.querySelector('.field-error');
    if (!error) {
        error = document.createElement('p');
        error.className = 'field-error';
        error.id = errorId;
        fieldElement.append(error);
    }
    if (error.textContent !== message) error.textContent = message;
    listFieldInputs(fieldElement).forEach(input => {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', errorId);
    });
}

function unmarkField(fieldElement) {
    const error = fieldElement.querySelector('.field-error');
    if (!error) return;
    error.remove();
    listFieldInputs(fieldElement).forEach(input => {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
    });
}

// Écrit chaque problème sous son champ et retire les messages réglés.
function renderFieldProblems(container, fields, problems) {
    const messages = new Map(problems.map(problem => [problem.field.id, problem.message]));
    fields.forEach(field => {
        const fieldElement = findFieldElement(container, field.id);
        if (messages.has(field.id)) markField(fieldElement, field, messages.get(field.id));
        else unmarkField(fieldElement);
    });
}

// Résumé près des boutons. `announce` : lu une fois par les lecteurs d'écran,
// au moment du blocage ; les mises à jour suivantes restent silencieuses.
function renderProblemSummary(problems, scope, announce, onGoToFirst) {
    const summary = document.getElementById('form-problems');
    summary.classList.toggle('hidden', problems.length === 0);
    if (problems.length === 0) {
        summary.replaceChildren();
        return;
    }
    const missingCount = problems.filter(problem => problem.kind === PROBLEM_MISSING).length;
    const text = document.createElement('p');
    text.className = 'form-problems-text';
    text.textContent = describeProblemCount(missingCount, problems.length - missingCount, scope);
    if (announce) text.setAttribute('role', 'alert');

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'form-problems-link';
    button.textContent = 'Aller à la première réponse à compléter';
    button.addEventListener('click', onGoToFirst);
    summary.replaceChildren(text, button);
}

function focusField(fieldElement) {
    fieldElement.scrollIntoView({ block: 'center' });
    listFieldInputs(fieldElement)[0].focus({ preventScroll: true });
}
