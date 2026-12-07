import { createElement } from './utils.js';

// ======== RÉCAP : GRAPHIQUES ========
// Une barre compte les personnes : une case par répondant concerné. Dessinée
// en SVG pour s'imprimer sans l'option « graphiques d'arrière-plan ». Elle est
// décorative (aria-hidden) : le libellé et le « n sur N » posés à côté en sont
// l'équivalent texte.

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
// Au-delà, les cases deviennent trop étroites : la barre reste continue.
const MAX_UNIT_CELLS = 20;
// Remplissages distincts sans compter sur la teinte. Les motifs sont définis
// une fois dans admin.html (svg.recap-defs).
const FILLS = ['var(--gray-900)', 'url(#recap-hatch)', 'var(--gray-600)', 'url(#recap-dots)', 'url(#recap-lines)', 'var(--gray-400)'];
const FULL_FILL = 0;
const OUTSIDE_OPTIONS_SUFFIX = ' (hors options)';
// Dimensions d'une case dans le repère du dessin ; le CSS donne la taille réelle.
const ROW_CELL = { width: 10, height: 8 };
const STACK_CELL = { width: 20, height: 11 };
const CELL_GAP = 1.5;
const CONTINUOUS_WIDTH = 200;

function formatShare(count, total) {
    return `${count} sur ${total}`;
}

function renderRect(x, width, height, fill) {
    const rect = document.createElementNS(SVG_NAMESPACE, 'rect');
    rect.setAttribute('x', x + 0.5);
    rect.setAttribute('y', 0.5);
    rect.setAttribute('width', width - 1);
    rect.setAttribute('height', height - 1);
    if (fill === null) rect.setAttribute('class', 'recap-cell-empty');
    else rect.style.fill = FILLS[fill];
    return rect;
}

// Remplissage de chaque personne, dans l'ordre des segments ; null = sans réponse.
function listCellFills(segments, total) {
    const fills = segments.flatMap(segment => Array(segment.count).fill(segment.fill));
    return [...fills, ...Array(Math.max(total - fills.length, 0)).fill(null)];
}

function renderUnitRects(segments, total, cell) {
    return listCellFills(segments, total)
        .map((fill, index) => renderRect(index * cell.width, cell.width - CELL_GAP, cell.height, fill));
}

function renderContinuousRects(segments, total, cell) {
    const filled = segments.reduce((sum, segment) => sum + segment.count, 0);
    const parts = filled < total ? [...segments, { count: total - filled, fill: null }] : segments;
    let x = 0;
    return parts.map(part => {
        const width = part.count / total * CONTINUOUS_WIDTH;
        const rect = renderRect(x, width, cell.height, part.fill);
        x += width;
        return rect;
    });
}

// `segments` : [{ count, fill }], `fill` rang dans FILLS. Une case par
// personne tant qu'elles restent lisibles.
function renderBar(segments, total, cell) {
    const hasUnits = total <= MAX_UNIT_CELLS;
    const bar = document.createElementNS(SVG_NAMESPACE, 'svg');
    bar.setAttribute('class', hasUnits ? 'recap-bar' : 'recap-bar recap-bar-continuous');
    bar.setAttribute('aria-hidden', 'true');
    bar.setAttribute('viewBox', `0 0 ${hasUnits ? total * cell.width : CONTINUOUS_WIDTH} ${cell.height}`);
    if (!hasUnits) bar.setAttribute('preserveAspectRatio', 'none');
    bar.style.setProperty('--units', total);
    bar.append(...(hasUnits ? renderUnitRects(segments, total, cell) : renderContinuousRects(segments, total, cell)));
    return bar;
}

function listTallies(field) {
    return [
        ...field.options,
        ...field.others.map(tally => ({ ...tally, label: tally.label + OUTSIDE_OPTIONS_SUFFIX }))
    ];
}

function renderRow(tally, askedCount, showNames) {
    const row = createElement('li', 'recap-row');
    row.append(
        createElement('span', 'recap-row-label', tally.label),
        renderBar([{ count: tally.count, fill: FULL_FILL }], askedCount, ROW_CELL),
        createElement('span', 'recap-share', formatShare(tally.count, askedCount))
    );
    if (showNames) row.append(createElement('span', 'recap-names', tally.respondents.join(', ')));
    return row;
}

// Une ligne par option : libellé, barre, « n sur N », et les pseudos si demandés.
function renderRows(tallies, askedCount, showNames) {
    const list = createElement('ul', showNames ? 'recap-rows recap-rows-named' : 'recap-rows');
    list.append(...tallies.map(tally => renderRow(tally, askedCount, showNames)));
    return list;
}

// Choix multiple dans la synthèse : options triées par décompte, celles que
// personne n'a choisies ramenées à une ligne.
function renderRankedRows(field) {
    const tallies = listTallies(field);
    const chosen = tallies.filter(tally => tally.count > 0).sort((a, b) => b.count - a.count);
    const unchosen = tallies.filter(tally => tally.count === 0);
    const chart = createElement('div', 'recap-chart');
    chart.append(renderRows(chosen, field.asked_count, false));
    if (unchosen.length > 0) {
        chart.append(createElement('p', 'recap-unchosen', `Jamais choisi : ${unchosen.map(tally => tally.label).join(', ')}`));
    }
    return chart;
}

function renderLegendItem(tally, fill, askedCount) {
    const item = createElement('li', 'recap-legend-item');
    const swatch = renderBar([{ count: 1, fill }], 1, ROW_CELL);
    item.append(swatch, createElement('span', 'recap-legend-label', tally.label), createElement('span', 'recap-share', formatShare(tally.count, askedCount)));
    return item;
}

// Choix unique dans la synthèse : une seule barre partagée entre les options,
// dans l'ordre du formulaire, et sa légende chiffrée.
function renderStack(field) {
    const tallies = listTallies(field).map((tally, index) => ({ ...tally, fill: index % FILLS.length }));
    const chosen = tallies.filter(tally => tally.count > 0);
    const chart = createElement('div', 'recap-chart recap-stack');
    const legend = createElement('ul', 'recap-legend');
    legend.append(...chosen.map(tally => renderLegendItem(tally, tally.fill, field.asked_count)));
    chart.append(renderBar(chosen, field.asked_count, STACK_CELL), legend);
    return chart;
}

export { renderRows, renderRankedRows, renderStack, listTallies, formatShare };
