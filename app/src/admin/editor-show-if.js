import { state } from './state.js';
import { createElement } from './utils.js';

// ======== ÉDITEUR : CONDITION show_if D'UN CHAMP ========
// show_if se saisit par l'API. L'éditeur le montre en clair et permet de le
// retirer, pour qu'une structure refusée à l'enregistrement (champ désigné
// déplacé, option renommée) se corrige sans l'API.

const NOTICE_ID = 'field-show-if';

function findSourceLabel(fieldId) {
    const source = state.currentFormStructure.sections
        .flatMap(section => section.fields)
        .find(field => field.id === fieldId);
    return source ? source.label : `${fieldId} (champ introuvable)`;
}

function describeShowIf(rule) {
    const options = rule.includes.map(option => `« ${option} »`).join(' ou ');
    return `Affiché seulement si la réponse à « ${findSourceLabel(rule.field)} » contient ${options}.`;
}

// Affiche la condition de `field` dans la fenêtre du champ, ou la masque
// s'il n'en a pas. `onRemove` est appelé après le retrait de la condition.
function showShowIfNotice(field, onRemove) {
    const notice = document.getElementById(NOTICE_ID);
    const hasRule = Boolean(field && field.show_if);
    notice.classList.toggle('hidden', !hasRule);
    if (!hasRule) {
        notice.replaceChildren();
        return;
    }

    const button = createElement('button', 'btn btn-sm btn-secondary', 'Retirer la condition');
    button.type = 'button';
    button.addEventListener('click', () => {
        delete field.show_if;
        notice.replaceChildren(createElement('p', 'field-show-if-text', 'Condition retirée. Enregistrez le formulaire pour l\'appliquer.'));
        onRemove();
    });
    notice.replaceChildren(
        createElement('span', 'form-label', 'Condition d\'affichage (show_if)'),
        createElement('p', 'field-show-if-text', describeShowIf(field.show_if)),
        button
    );
}

export { showShowIfNotice };
