import { createElement } from './utils.js';
import { api } from './api.js';
import { showView } from './dashboard.js';
import { navigateTo } from './router.js';
import { renderFormPicker, findOnlyAnsweredFormId, rememberForm, readRememberedFormId } from './recap-picker.js';
import { renderSynthesisView } from './recap-synthesis.js';
import { renderQuestionsView, QUESTION_ID_PREFIX } from './recap-questions.js';
import { renderRespondentView } from './recap-respondent.js';
import { TAB_SUMMARY, TAB_QUESTIONS, TAB_RESPONDENT, TABS, buildRecapHash, readRecapPath } from './recap-links.js';

// ======== RÉCAP DES RÉPONSES D'UN FORMULAIRE ========

const DEFAULT_TITLE = 'Récap des réponses';
const TAB_LINK_ID_PREFIX = 'recap-tab-';

const view = { forms: [], formId: null, recap: null, includeDrafts: false, path: { tab: TAB_SUMMARY, target: null } };

async function loadRecap(includeDrafts) {
    view.recap = await api(`/admin/forms/${view.formId}/recap?include_drafts=${includeDrafts ? 1 : 0}`);
    view.includeDrafts = includeDrafts;
}

function renderPicker(selectedFormId) {
    const picker = view.forms.length === 0
        ? []
        : [renderFormPicker(view.forms, selectedFormId, formId => navigateTo('recap', { id: formId }))];
    document.getElementById('recap-picker').replaceChildren(...picker);
}

// Section sans récap affiché : choix d'un formulaire, ou raison de son absence.
function renderWithoutRecap(message, messageClass) {
    view.recap = null;
    view.formId = null;
    renderPicker(readRememberedFormId(view.forms));
    document.getElementById('recap-form-title').textContent = DEFAULT_TITLE;
    document.getElementById('recap-lead').textContent = '';
    document.getElementById('recap-actions').classList.add('hidden');
    document.getElementById('recap-content').replaceChildren(createElement('p', messageClass, message));
}

async function openForm(formId, path) {
    // Le choix d'inclure les brouillons tient tant qu'on reste sur le même formulaire.
    const includeDrafts = formId === view.formId && view.includeDrafts;
    Object.assign(view, { formId, path });
    try {
        await loadRecap(includeDrafts);
    } catch (error) {
        renderWithoutRecap(error.message, 'message message-error');
        return;
    }
    rememberForm(formId);
    document.getElementById('recap-include-drafts').checked = includeDrafts;
    document.getElementById('recap-actions').classList.remove('hidden');
    renderPicker(formId);
    renderRecap();
    focusTarget();
}

// Section Récap. Sans formulaire demandé : le seul qui a des réponses s'ouvre
// directement, sinon le choix est proposé avec le dernier consulté présélectionné.
// `rest` : la suite de l'adresse après l'identifiant, [onglet, cible].
async function viewRecap(requestedFormId, rest) {
    showView('recap');
    view.forms = await api('/admin/recap/forms');
    const formId = requestedFormId || findOnlyAnsweredFormId(view.forms);
    if (!formId) {
        const message = view.forms.length === 0
            ? 'Aucun formulaire pour l\'instant. Créez-en un pour lire ici le récap de ses réponses.'
            : 'Choisissez un formulaire pour lire le récap de ses réponses.';
        renderWithoutRecap(message, 'recap-prompt');
        return;
    }
    // replaceState ne déclenche pas hashchange : l'adresse devient celle du
    // formulaire ouvert, pour qu'un rechargement y revienne.
    if (!requestedFormId) history.replaceState(null, '', buildRecapHash(formId, TAB_SUMMARY));
    await openForm(formId, readRecapPath(rest));
}

async function toggleRecapDrafts(includeDrafts) {
    try {
        await loadRecap(includeDrafts);
    } catch (error) {
        document.getElementById('recap-include-drafts').checked = view.includeDrafts;
        alert(error.message);
        return;
    }
    renderRecap();
}

// Arrivée sur une question depuis la synthèse : elle est amenée à l'écran.
function focusTarget() {
    if (view.path.tab !== TAB_QUESTIONS || !view.path.target) return;
    const question = document.getElementById(QUESTION_ID_PREFIX + view.path.target);
    if (!question) return;
    question.scrollIntoView();
    question.focus({ preventScroll: true });
}

function renderTabs(formId, currentTab) {
    const tabs = createElement('nav', 'recap-tabs');
    tabs.setAttribute('aria-label', 'Lectures du récap');
    TABS.forEach(tab => {
        const link = createElement('a', 'recap-tab', tab.label);
        link.id = TAB_LINK_ID_PREFIX + tab.id;
        link.href = buildRecapHash(formId, tab.id);
        if (tab.id === currentTab) link.setAttribute('aria-current', 'page');
        tabs.append(link);
    });
    return tabs;
}

function renderNoAnswer(recap) {
    const hasOnlyExcludedDrafts = recap.counts.draft > 0 && !recap.include_drafts;
    const message = hasOnlyExcludedDrafts
        ? 'Aucune réponse envoyée pour l\'instant. Cochez « Inclure les brouillons » pour lire les réponses en cours.'
        : 'Aucune réponse pour l\'instant.';
    return createElement('p', 'recap-prompt', message);
}

// Le pseudo demandé peut être un brouillon qui n'est pas, ou plus, compté.
function findSelectedName(recap, target) {
    return recap.respondents.some(respondent => respondent.included && respondent.name === target) ? target : null;
}

function renderTab(recap, path) {
    if (path.tab === TAB_QUESTIONS) return renderQuestionsView(recap);
    if (path.tab === TAB_RESPONDENT) return renderRespondentView(recap, findSelectedName(recap, path.target));
    return renderSynthesisView(recap);
}

function renderRecap() {
    const { recap, path } = view;
    // Le lien suivi est reconstruit par le rendu : le focus lui est rendu.
    const focusedId = document.activeElement.id;
    document.getElementById('recap-form-title').textContent = recap.form.title;
    document.getElementById('recap-lead').textContent = recap.summary.participation.sentences.join(' ');
    const content = recap.total === 0
        ? [renderNoAnswer(recap)]
        : [renderTabs(recap.form.id, path.tab), renderTab(recap, path)];
    document.getElementById('recap-content').replaceChildren(...content);
    const focused = focusedId ? document.getElementById(focusedId) : null;
    if (focused) focused.focus();
}

export { viewRecap, toggleRecapDrafts };
