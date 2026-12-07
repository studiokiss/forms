import { createElement } from './utils.js';
import { renderRows, listTallies } from './recap-charts.js';

// ======== RÉCAP : VUE PAR QUESTION ========

const QUESTION_ID_PREFIX = 'recap-question-';

function isChoiceField(field) {
    return Array.isArray(field.options);
}

// Question dont la réponse sert de nom au répondant : elle alimente la liste
// des répondants, elle n'est pas reprise comme question.
function listQuestions(section, pseudoFieldId) {
    return section.fields.filter(field => field.id !== pseudoFieldId);
}

function describeConcerned(field, total) {
    const persons = field.asked_count > 1 ? 'personnes' : 'personne';
    return field.asked_count === 0
        ? 'Question conditionnelle, posée à personne.'
        : `Question conditionnelle, posée à ${field.asked_count} ${persons} sur ${total}.`;
}

function renderFreeAnswers(field) {
    if (field.answers.length === 0) return [createElement('p', 'recap-muted', 'Aucune réponse.')];
    return field.answers.map(answer => {
        const line = createElement('p', 'recap-free-answer');
        line.append(createElement('b', 'recap-name', answer.respondent), createElement('span', '', answer.value));
        return line;
    });
}

function renderAnswers(field) {
    if (field.asked_count === 0) return [];
    return isChoiceField(field)
        ? [renderRows(listTallies(field), field.asked_count, true)]
        : renderFreeAnswers(field);
}

function renderQuestion(field, total) {
    const question = createElement('section', 'recap-question');
    question.id = QUESTION_ID_PREFIX + field.id;
    // Cible d'un lien venu de la synthèse : doit pouvoir recevoir le focus.
    question.tabIndex = -1;
    question.append(createElement('h3', 'recap-question-label', field.label));
    if (field.conditional) question.append(createElement('p', 'recap-muted', describeConcerned(field, total)));
    question.append(...renderAnswers(field));
    return question;
}

function renderQuestionsView(recap) {
    const container = createElement('div', 'recap-questions');
    recap.sections.forEach(section => {
        const questions = listQuestions(section, recap.pseudo_field_id);
        if (questions.length === 0) return;
        const part = createElement('section', 'recap-part');
        part.append(
            createElement('h2', 'recap-part-title', section.title),
            ...questions.map(field => renderQuestion(field, recap.total))
        );
        container.append(part);
    });
    return container;
}

export { renderQuestionsView, isChoiceField, listQuestions, QUESTION_ID_PREFIX };
