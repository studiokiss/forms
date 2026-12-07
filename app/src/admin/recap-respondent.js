import { createElement } from './utils.js';
import { isChoiceField, listQuestions } from './recap-questions.js';
import { TAB_RESPONDENT, buildRecapHash } from './recap-links.js';

// ======== RÉCAP : VUE PAR RÉPONDANT ========
// Les réponses d'un répondant se relisent dans les décomptes par question :
// les noms renvoyés par le serveur sont tous distincts.

const DRAFT_STATUS = 'draft';
const ROSTER_LINK_ID_PREFIX = 'recap-who-';

function renderRosterEntry(respondent, index, formId, selectedName) {
    const item = createElement('li', 'recap-roster-item');
    const isDraft = respondent.status === DRAFT_STATUS;
    if (!respondent.included) {
        item.append(createElement('span', 'recap-roster-out', `${respondent.name}, brouillon non compté`));
        return item;
    }
    const link = createElement('a', 'recap-roster-link', respondent.name);
    link.id = ROSTER_LINK_ID_PREFIX + index;
    link.href = buildRecapHash(formId, TAB_RESPONDENT, respondent.name);
    if (respondent.name === selectedName) link.setAttribute('aria-current', 'true');
    item.append(link);
    if (isDraft) item.append(createElement('span', 'recap-roster-note', ' (brouillon)'));
    return item;
}

// Liste des pseudos : chacun mène à ses réponses. Sert de rappel dans la
// synthèse et de navigation dans la vue par répondant.
function renderRoster(recap, selectedName) {
    const roster = createElement('nav', 'recap-roster');
    roster.setAttribute('aria-label', 'Répondants');
    const list = createElement('ul', 'recap-roster-list');
    list.append(...recap.respondents.map((respondent, index) => renderRosterEntry(respondent, index, recap.form.id, selectedName)));
    roster.append(list);
    return roster;
}

function listAnswers(field, respondentName) {
    if (isChoiceField(field)) {
        return [...field.options, ...field.others]
            .filter(tally => tally.respondents.includes(respondentName))
            .map(tally => tally.label);
    }
    return field.answers
        .filter(answer => answer.respondent === respondentName)
        .map(answer => answer.value);
}

function renderAnswerValue(answers, wasAsked) {
    if (!wasAsked) return createElement('dd', 'recap-answer-value recap-muted', 'Question non posée');
    if (answers.length === 0) return createElement('dd', 'recap-answer-value recap-muted', 'Sans réponse');
    const value = createElement('dd', 'recap-answer-value');
    value.append(...answers.map(answer => createElement('span', 'recap-answer-line', answer)));
    return value;
}

function renderAnswerRow(field, respondentName) {
    const row = createElement('div', 'recap-answer');
    row.append(
        createElement('dt', 'recap-answer-label', field.label),
        renderAnswerValue(listAnswers(field, respondentName), !field.not_asked.includes(respondentName))
    );
    return row;
}

function renderPersonSections(recap, respondentName) {
    return recap.sections.flatMap(section => {
        const questions = listQuestions(section, recap.pseudo_field_id);
        if (questions.length === 0) return [];
        const part = createElement('section', 'recap-part');
        const answers = createElement('dl', 'recap-answers');
        answers.append(...questions.map(field => renderAnswerRow(field, respondentName)));
        part.append(createElement('h3', 'recap-part-title', section.title), answers);
        return [part];
    });
}

function renderPerson(recap, selectedName) {
    const person = createElement('div', 'recap-person');
    if (!selectedName) {
        person.append(createElement('p', 'recap-prompt', 'Choisissez un pseudo pour lire toutes ses réponses.'));
        return person;
    }
    person.append(createElement('h2', 'recap-person-name', selectedName), ...renderPersonSections(recap, selectedName));
    return person;
}

function renderRespondentView(recap, selectedName) {
    const container = createElement('div', 'recap-by-respondent');
    container.append(renderRoster(recap, selectedName), renderPerson(recap, selectedName));
    return container;
}

export { renderRespondentView, renderRoster };
