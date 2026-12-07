import { createElement } from './utils.js';
import { renderRankedRows, renderStack, listTallies, formatShare } from './recap-charts.js';
import { renderRoster } from './recap-respondent.js';
import { TAB_QUESTIONS, buildRecapHash } from './recap-links.js';

// ======== RÉCAP : SYNTHÈSE ========
// Le texte vient du serveur (recap.summary) ; cette vue le met en page et
// pose à côté de chaque question à choix le graphique tiré des décomptes.

const KIND_SINGLE = 'single';
const KIND_FREE = 'free';
const COPY_DONE_MESSAGE = 'Compte rendu copié.';
const COPY_REFUSED_MESSAGE = 'Le navigateur a refusé la copie. Le texte est sélectionné ci-dessous : copiez-le au clavier.';

function showCopyFallback(text, box) {
    const area = createElement('textarea', 'recap-copy-text');
    area.readOnly = true;
    area.value = text;
    area.setAttribute('aria-label', 'Compte rendu à copier');
    box.replaceChildren(area);
    area.focus();
    area.select();
}

function renderCopy(text) {
    const copy = createElement('div', 'recap-copy');
    const button = createElement('button', 'btn btn-secondary btn-sm', 'Copier le compte rendu');
    button.type = 'button';
    const status = createElement('p', 'recap-copy-status');
    status.setAttribute('role', 'status');
    const fallback = createElement('div', 'recap-copy-fallback');

    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(text);
        } catch (error) {
            // Presse-papiers refusé ou absent (page hors HTTPS) : le texte est
            // donné à copier à la main.
            status.textContent = COPY_REFUSED_MESSAGE;
            showCopyFallback(text, fallback);
            return;
        }
        fallback.replaceChildren();
        status.textContent = COPY_DONE_MESSAGE;
    });
    copy.append(button, status, fallback);
    return copy;
}

function renderAttentionPoint(point) {
    const item = createElement('li', 'recap-attention-item');
    const detail = createElement('p', 'recap-attention-detail');
    detail.append(
        `${point.count > 1 ? 'répondent' : 'répond'} «\u00a0${point.option}\u00a0» : `,
        createElement('b', 'recap-name', point.respondents.join(', '))
    );
    const text = createElement('div', 'recap-attention-text');
    text.append(createElement('p', 'recap-attention-question', point.label), detail);
    item.append(createElement('span', 'recap-attention-share', formatShare(point.count, point.asked_count)), text);
    return item;
}

function renderAttention(points) {
    const block = createElement('section', 'recap-attention');
    const list = createElement('ul', 'recap-attention-list');
    list.append(...points.map(renderAttentionPoint));
    block.append(
        createElement('h2', 'recap-part-title', 'Points d\'attention'),
        createElement('p', 'recap-muted', 'Les questions où une bonne part du groupe répond non, aucun ou ne pas savoir, de la plus partagée à la moins partagée.'),
        list
    );
    return block;
}

function renderChart(question, field) {
    const hasAnswer = field.asked_count > 0 && listTallies(field).some(tally => tally.count > 0);
    if (!hasAnswer) return [];
    return [question.kind === KIND_SINGLE ? renderStack(field) : renderRankedRows(field)];
}

function renderFreeLink(field, formId) {
    if (field.answers.length === 0) return [];
    const link = createElement('a', 'recap-link', 'Lire ces réponses');
    link.href = buildRecapHash(formId, TAB_QUESTIONS, field.id);
    return [link];
}

function renderItem(question, field, formId) {
    const item = createElement('div', 'recap-item');
    const text = createElement('div', 'recap-item-text');
    text.append(
        createElement('h3', 'recap-question-label', question.label),
        createElement('p', 'recap-sentences', question.sentences.join(' '))
    );
    item.append(text);
    if (question.kind === KIND_FREE) text.append(...renderFreeLink(field, formId));
    else item.append(...renderChart(question, field));
    return item;
}

function renderPart(section, fieldsById, formId) {
    const part = createElement('section', 'recap-part');
    part.append(
        createElement('h2', 'recap-part-title', section.title),
        ...section.questions.map(question => renderItem(question, fieldsById.get(question.id), formId))
    );
    return part;
}

function renderSynthesisView(recap) {
    const { summary } = recap;
    const fieldsById = new Map(recap.sections.flatMap(section => section.fields).map(field => [field.id, field]));
    const container = createElement('div', 'recap-synthesis');
    const who = createElement('section', 'recap-who');
    who.append(createElement('h2', 'recap-who-title', 'Ont répondu'), renderRoster(recap, null));

    container.append(who, renderCopy(summary.text));
    if (summary.attention.length > 0) container.append(renderAttention(summary.attention));
    container.append(...summary.sections.map(section => renderPart(section, fieldsById, recap.form.id)));
    return container;
}

export { renderSynthesisView };
