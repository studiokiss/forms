// Étapes de /f/ : une section à la fois quand le formulaire en compte
// plusieurs. Une section dont tous les champs sont masqués (show_if) est
// fermée : elle est sautée et ne compte pas dans « Partie x sur n ».
// Les étapes ouvertes sont calculées par l'appelant (listOpenSectionIndexes)
// et transmises ici sous forme d'indices de section, dans l'ordre.

let stepPanels = [];
let openStepIndexes = [];
let currentStepIndex = 0;
let stepStorageKey = null;
let isStepValid = null;

// ---- Calculs, sans DOM ----

function pickNextStep(openIndexes, currentIndex) {
    return openIndexes.find(index => index > currentIndex);
}

function pickPreviousStep(openIndexes, currentIndex) {
    // Array.prototype.findLast manque à Safari avant 15.4.
    return openIndexes.filter(index => index < currentIndex).pop();
}

// Étape à rouvrir au chargement : celle mémorisée si elle est encore ouverte,
// sinon la première.
function pickResumeStep(openIndexes, storedValue) {
    const storedIndex = parseInt(storedValue, 10);
    return openIndexes.includes(storedIndex) ? storedIndex : openIndexes[0];
}

function describeStepPosition(openIndexes, currentIndex) {
    return { position: openIndexes.indexOf(currentIndex) + 1, total: openIndexes.length };
}

// ---- Affichage ----

function hasFormSteps() {
    return stepPanels.length > 1;
}

function hasNextStep() {
    return pickNextStep(openStepIndexes, currentStepIndex) !== undefined;
}

function renderStepProgress({ position, total }) {
    // Zone aria-live : la réécrire à l'identique la ferait relire à chaque réponse.
    const label = document.getElementById('form-steps-label');
    const text = `Partie ${position} sur ${total}`;
    if (label.textContent !== text) label.textContent = text;

    const bar = document.getElementById('form-steps-bar');
    bar.setAttribute('aria-valuemax', total);
    bar.setAttribute('aria-valuenow', position);
    const segments = [];
    for (let index = 1; index <= total; index++) {
        const segment = document.createElement('div');
        segment.className = 'progress-step';
        segment.classList.toggle('completed', index < position);
        segment.classList.toggle('current', index === position);
        segments.push(segment);
    }
    bar.replaceChildren(...segments);
}

// À rappeler quand l'affichage des champs change : une réponse peut ouvrir ou
// fermer une section suivante, donc changer le total et la dernière étape.
function refreshStepControls(openIndexes) {
    if (!hasFormSteps()) return;
    openStepIndexes = openIndexes;
    const hasNext = hasNextStep();

    renderStepProgress(describeStepPosition(openStepIndexes, currentStepIndex));
    document.getElementById('prev-step-btn').classList.toggle('hidden', pickPreviousStep(openStepIndexes, currentStepIndex) === undefined);
    document.getElementById('next-step-btn').classList.toggle('hidden', !hasNext);
    document.getElementById('questionnaire-form').classList.toggle('has-next-step', hasNext);
}

function showStep(index) {
    currentStepIndex = index;
    stepPanels.forEach((panel, panelIndex) => panel.classList.toggle('active', panelIndex === index));
    writeLocalCache(stepStorageKey, index);
    refreshStepControls(openStepIndexes);
}

// Changement d'étape demandé par l'utilisateur : la page remonte à l'indicateur
// de progression et le focus passe au titre de la section.
function moveToStep(index) {
    showStep(index);
    document.getElementById('form-steps').scrollIntoView({ block: 'start' });
    stepPanels[index].querySelector('.section-title').focus({ preventScroll: true });
}

function goToNextStep() {
    if (!isStepValid(currentStepIndex)) return;
    moveToStep(pickNextStep(openStepIndexes, currentStepIndex));
}

function goToPreviousStep() {
    moveToStep(pickPreviousStep(openStepIndexes, currentStepIndex));
}

// Affiche l'étape qui contient `element`, sans déplacer le focus.
function showStepContaining(element) {
    if (!hasFormSteps()) return;
    showStep(stepPanels.findIndex(panel => panel.contains(element)));
}

// `validateStep(index)` signale les champs manquants de la section et renvoie
// true si l'on peut la quitter. `openIndexes` : sections ouvertes au chargement.
function setupFormSteps(storageKey, validateStep, openIndexes) {
    const sections = Array.from(document.querySelectorAll('#sections-container .section'));
    if (sections.length < 2 || openIndexes.length === 0) return;

    stepPanels = sections;
    openStepIndexes = openIndexes;
    stepStorageKey = storageKey;
    isStepValid = validateStep;
    stepPanels.forEach(panel => {
        panel.classList.add('form-panel');
        panel.querySelector('.section-title').tabIndex = -1;
    });

    document.getElementById('form-steps').classList.remove('hidden');
    document.getElementById('prev-step-btn').addEventListener('click', goToPreviousStep);
    document.getElementById('next-step-btn').addEventListener('click', goToNextStep);
    showStep(pickResumeStep(openStepIndexes, readLocalCache(stepStorageKey)));
}
