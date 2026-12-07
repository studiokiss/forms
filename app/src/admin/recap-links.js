// ======== RÉCAP : ADRESSES ========
// #recap/<formulaire>/<onglet>[/<cible>] : la cible est un pseudo dans
// l'onglet par répondant, l'identifiant d'une question dans l'onglet par question.

const TAB_SUMMARY = 'synthese';
const TAB_QUESTIONS = 'questions';
const TAB_RESPONDENT = 'repondant';
const TABS = [
    { id: TAB_SUMMARY, label: 'Synthèse' },
    { id: TAB_QUESTIONS, label: 'Par question' },
    { id: TAB_RESPONDENT, label: 'Par répondant' }
];

function buildRecapHash(formId, tab, target) {
    const base = `#recap/${formId}/${tab}`;
    return target ? `${base}/${encodeURIComponent(target)}` : base;
}

// Lit [onglet, cible] tels que le routeur les découpe. Un onglet inconnu ou
// une cible mal encodée ramènent à la synthèse, sans cible.
function readRecapPath(rest) {
    const [tab, rawTarget] = rest;
    if (!TABS.some(known => known.id === tab)) return { tab: TAB_SUMMARY, target: null };
    if (!rawTarget) return { tab, target: null };
    try {
        return { tab, target: decodeURIComponent(rawTarget) };
    } catch (error) {
        if (!(error instanceof URIError)) throw error;
        return { tab: TAB_SUMMARY, target: null };
    }
}

export { TAB_SUMMARY, TAB_QUESTIONS, TAB_RESPONDENT, TABS, buildRecapHash, readRecapPath };
