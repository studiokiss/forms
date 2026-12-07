import { createElement } from './utils.js';

// ======== RÉCAP : CHOIX DU FORMULAIRE ========

const LAST_FORM_STORAGE_KEY = 'kiss_admin_recap_form';
const OUTSIDE_PROJECT_LABEL = 'Hors projet';
const FORM_SELECT_ID = 'recap-form-select';

function rememberForm(formId) {
    localStorage.setItem(LAST_FORM_STORAGE_KEY, formId);
}

function readRememberedFormId(forms) {
    const formId = parseInt(localStorage.getItem(LAST_FORM_STORAGE_KEY), 10);
    return forms.some(form => form.id === formId) ? formId : null;
}

// Identifiant du seul formulaire qui a des réponses envoyées, ou null s'il
// n'y en a aucun ou plusieurs.
function findOnlyAnsweredFormId(forms) {
    const answered = forms.filter(form => form.submitted_count > 0);
    return answered.length === 1 ? answered[0].id : null;
}

function formatFormOption(form) {
    const count = form.submitted_count;
    const answers = count > 1 ? `${count} réponses envoyées` : `${count} réponse envoyée`;
    return `${form.title} (${answers})`;
}

// `forms` arrive déjà trié par projet : un groupe s'ouvre à chaque changement.
function appendFormOptions(select, forms) {
    let group = null;
    let groupProjectId;
    forms.forEach(form => {
        if (group === null || form.project_id !== groupProjectId) {
            group = document.createElement('optgroup');
            group.label = form.project_name || OUTSIDE_PROJECT_LABEL;
            groupProjectId = form.project_id;
            select.append(group);
        }
        group.append(new Option(formatFormOption(form), form.id));
    });
}

// `onOpen(formId)` est appelé quand un formulaire est demandé.
function renderFormPicker(forms, selectedFormId, onOpen) {
    const picker = createElement('form', 'recap-form-picker');
    const label = createElement('label', 'recap-form-label', 'Formulaire');
    label.htmlFor = FORM_SELECT_ID;
    const select = createElement('select', 'form-select');
    select.id = FORM_SELECT_ID;
    select.required = true;
    select.append(new Option('Choisir un formulaire…', ''));
    appendFormOptions(select, forms);
    select.value = selectedFormId || '';

    const button = createElement('button', 'btn btn-secondary btn-sm', 'Afficher le récap');
    button.type = 'submit';
    picker.addEventListener('submit', event => {
        event.preventDefault();
        onOpen(parseInt(select.value, 10));
    });

    picker.append(label, select, button);
    return picker;
}

export { renderFormPicker, findOnlyAnsweredFormId, rememberForm, readRememberedFormId };
