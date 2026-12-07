// Security: HTML escape function to prevent XSS
function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const str = String(text);
    const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    };
    return str.replace(/[&<>"']/g, m => map[m]);
}

// State
let formData = {};
let formStructure = null;
let submissionToken = null;
// Un double clic sur « Envoyer » ne doit pas créer deux soumissions.
let isSubmitting = false;
let wasAlreadySubmitted = false;
let isLocked = false; // soumission validée/archivée par l'admin : lecture seule
let autoSaveTimeout = null;
let isAutoSaving = false;
let pendingAutoSave = false;

const PROJECT_LOGO_PATH_PREFIX = '/uploads/logos/';
const LOCKED_MESSAGE = 'Cette soumission a été validée par Studio Kiss et ne peut plus être modifiée. Contactez-nous pour la rouvrir.';

// Get slug and prefill from URL: /f/slug or /f/slug/prefillData
const pathParts = window.location.pathname.split('/f/')[1]?.split('/') || [];
const slug = pathParts[0];
const prefillCode = pathParts[1] || null;
const STORAGE_KEY = `kiss_form_${slug}`;
const STEP_STORAGE_KEY = `${STORAGE_KEY}_step`;

// API Helper
async function api(endpoint, options = {}) {
    const res = await fetch(`/api${endpoint}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...options.headers
        }
    });

    const data = await res.json();

    if (!res.ok) {
        const error = new Error(data.error || 'Erreur serveur');
        error.status = res.status;
        throw error;
    }

    return data;
}

// Load form
async function loadForm() {
    try {
        const data = await api(`/form/${slug}`);
        formStructure = data.structure;
        if (data.project) showProjectLogo(data.project);

        document.getElementById('form-title').textContent = formStructure.title;
        document.getElementById('form-description').textContent = formStructure.description || '';

        // Try to load existing submission or draft
        await loadExistingData();

        // Render form
        renderForm();

        // Show form
        document.getElementById('loading').classList.add('hidden');
        document.getElementById('form-view').classList.remove('hidden');

        // Setup auto-save
        setupAutoSave();

        if (isLocalCacheRefused()) showLocalCacheNotice();

    } catch (error) {
        // Rediriger vers une 404 générique (ne révèle rien sur l'application)
        window.location.href = '/404';
    }
}

function showLocalCacheNotice() {
    const notice = document.createElement('div');
    notice.className = 'message message-warning';
    notice.textContent = 'Votre navigateur ne garde rien sur cet appareil. Remplissez et envoyez le formulaire sans recharger ni fermer la page.';
    document.getElementById('sections-container').before(notice);
}

// Remplace le logo Studio Kiss de l'en-tête par celui du projet. Le chemin
// passe par la propriété src du DOM, jamais par du HTML concaténé.
function showProjectLogo(project) {
    if (typeof project.logo !== 'string' || !project.logo.startsWith(PROJECT_LOGO_PATH_PREFIX)) return;
    const logo = document.createElement('img');
    logo.src = project.logo;
    logo.alt = project.name;
    logo.className = 'client-logo-img';
    const container = document.getElementById('form-logo');
    container.className = 'client-logo';
    container.replaceChildren(logo);
}

// Load existing data
async function loadExistingData() {
    // Check localStorage
    const stored = readLocalCache(STORAGE_KEY);
    if (stored) {
        try {
            const parsed = JSON.parse(stored);
            formData = parsed.data || {};
            const isLegacyDraft = isDraftFromBeforeTokens(parsed);
            submissionToken = isLegacyDraft ? null : (parsed.submissionToken || null);
            wasAlreadySubmitted = isLegacyDraft ? false : (parsed.wasAlreadySubmitted || false);

            if (submissionToken) await applyServerLock();
            return; // Données existantes, on ne prérempli pas
        } catch (e) {
            // Invalid stored data, ignore
        }
    }

    // Préremplir avec le code prefill (seulement si pas de données existantes)
    if (prefillCode) {
        try {
            const decoded = JSON.parse(atob(prefillCode));
            formData = decoded;
        } catch (e) {
            // Invalid prefill code, ignore
        }
    }
}

// Un brouillon enregistré avant les jetons ne porte qu'un identifiant numérique,
// que le serveur refuse. Ses réponses locales sont gardées mais repartent d'une
// soumission neuve, jamais envoyée : ni jeton, ni avertissement « déjà soumis ».
function isDraftFromBeforeTokens(storedDraft) {
    return storedDraft.submissionId !== undefined;
}

// Le statut n'est pas persisté localement : l'admin a pu verrouiller
// la soumission entre-temps. En cas de verrou, afficher la version
// serveur (validée) plutôt qu'un cache local divergent.
async function applyServerLock() {
    try {
        const submission = await api(`/form/${slug}/submission`, { headers: { 'X-Submission-Token': submissionToken } });
        isLocked = submission.status === 'validated' || submission.status === 'archived';
        if (isLocked) formData = submission.data;
    } catch (e) {
        // Hors ligne ou jeton inconnu : le serveur tranchera (409, 404) à la première sauvegarde
    }
}

// Render form
function renderForm() {
    const container = document.getElementById('sections-container');
    container.innerHTML = '';

    formStructure.sections.forEach(section => {
        const sectionEl = document.createElement('div');
        sectionEl.className = 'section';
        sectionEl.innerHTML = `<h2 class="section-title">${escapeHtml(section.title)}</h2>`;

        section.fields.forEach(field => {
            const fieldEl = createFieldElement(field);
            sectionEl.appendChild(fieldEl);
        });

        container.appendChild(sectionEl);
    });

    // Show warning if already submitted
    if (wasAlreadySubmitted) {
        document.getElementById('submission-warning').classList.remove('hidden');
    }

    applyFieldVisibility(container, formStructure.sections, formData);
    setupFormSteps(
        STEP_STORAGE_KEY,
        stepIndex => checkRequiredFields([formStructure.sections[stepIndex]], SCOPE_STEP),
        listOpenSectionIndexes(formStructure.sections, formData)
    );

    if (isLocked) lockForm(LOCKED_MESSAGE);
}

// Sections dont les problèmes restent affichés depuis le dernier passage
// bloqué (null : aucun), et la portée dite dans le résumé.
let reportedSections = null;
let reportedScope = '';

function goToProblem(problem) {
    const fieldElement = findFieldElement(document.getElementById('sections-container'), problem.field.id);
    showStepContaining(fieldElement);
    focusField(fieldElement);
}

// Réécrit les messages des sections signalées d'après la saisie du moment.
function renderReportedProblems(announce) {
    const container = document.getElementById('sections-container');
    const { hiddenFieldIds } = evaluateFieldVisibility(formStructure.sections, formData);
    const problems = reportedSections ? listFieldProblems(container, reportedSections, formData, hiddenFieldIds) : [];
    if (problems.length === 0) reportedSections = null;
    renderFieldProblems(container, formStructure.sections.flatMap(section => section.fields), problems);
    renderProblemSummary(problems, reportedScope, announce, () => goToProblem(problems[0]));
    return problems;
}

// Signale les réponses manquantes ou mal formées de `sections` et amène au
// premier champ concerné, en affichant son étape. Renvoie true s'il n'y en a pas.
function checkRequiredFields(sections, scope) {
    reportedSections = sections;
    reportedScope = scope;
    const problems = renderReportedProblems(true);
    if (problems.length === 0) return true;
    goToProblem(problems[0]);
    return false;
}

// Passe le formulaire en lecture seule : soumission verrouillée par l'admin.
function lockForm(message) {
    isLocked = true;
    clearTimeout(autoSaveTimeout);
    pendingAutoSave = false;
    document.querySelectorAll('#questionnaire-form input, #questionnaire-form select, #questionnaire-form textarea, #questionnaire-form .pseudo-generator button')
        .forEach(el => { el.disabled = true; });
    document.getElementById('save-draft-btn').classList.add('hidden');
    document.getElementById('submit-btn').classList.add('hidden');
    const warning = document.getElementById('submission-warning');
    warning.textContent = message;
    warning.classList.remove('hidden');
}

// Create field element
function createFieldElement(field) {
    const div = document.createElement('div');
    div.className = 'field';
    div.dataset.fieldId = field.id;

    if (readShowRule(field)) div.classList.add('conditional');

    const labelClass = field.required ? 'field-label required' : 'field-label';
    const value = formData[field.id];

    let inputHtml = '';

    // Escape field properties for safe HTML insertion
    const safeId = escapeHtml(field.id);
    const safeType = escapeHtml(field.type);
    const safeValue = escapeHtml(value || '');

    switch (field.type) {
        case 'text':
        case 'email':
        case 'tel':
        case 'date':
            inputHtml = `
                <input
                    type="${safeType}"
                    id="${safeId}"
                    name="${safeId}"
                    class="field-input"
                    value="${safeValue}"
                    ${field.required ? 'required' : ''}
                >
            `;
            break;

        case 'textarea':
            inputHtml = `
                <textarea
                    id="${safeId}"
                    name="${safeId}"
                    class="field-textarea"
                    ${field.required ? 'required' : ''}
                >${safeValue}</textarea>
            `;
            break;

        case 'select':
            inputHtml = `
                <select
                    id="${safeId}"
                    name="${safeId}"
                    class="field-select"
                    ${field.required ? 'required' : ''}
                >
                    <option value="">Sélectionnez...</option>
                    ${field.options.map(opt => `
                        <option value="${escapeHtml(opt)}" ${value === opt ? 'selected' : ''}>${escapeHtml(opt)}</option>
                    `).join('')}
                </select>
            `;
            break;

        case 'radio':
            inputHtml = `
                <div class="field-options">
                    ${field.options.map(opt => `
                        <div class="option">
                            <input
                                type="radio"
                                id="${safeId}_${escapeHtml(opt)}"
                                name="${safeId}"
                                value="${escapeHtml(opt)}"
                                ${value === opt ? 'checked' : ''}
                                ${field.required ? 'required' : ''}
                            >
                            <label for="${safeId}_${escapeHtml(opt)}">${escapeHtml(opt)}</label>
                        </div>
                    `).join('')}
                </div>
            `;
            break;

        case 'checkbox':
            const checkedValues = Array.isArray(value) ? value : [];
            // Use chips style for fields with more than 6 options
            const useChips = field.options && field.options.length > 6;
            if (useChips) {
                inputHtml = `
                    <div class="field-chips">
                        ${field.options.map(opt => `
                            <div class="chip">
                                <input
                                    type="checkbox"
                                    id="${safeId}_${escapeHtml(opt)}"
                                    name="${safeId}"
                                    value="${escapeHtml(opt)}"
                                    ${checkedValues.includes(opt) ? 'checked' : ''}
                                >
                                <label for="${safeId}_${escapeHtml(opt)}">${escapeHtml(opt)}</label>
                            </div>
                        `).join('')}
                    </div>
                `;
            } else {
                inputHtml = `
                    <div class="field-options">
                        ${field.options.map(opt => `
                            <div class="option">
                                <input
                                    type="checkbox"
                                    id="${safeId}_${escapeHtml(opt)}"
                                    name="${safeId}"
                                    value="${escapeHtml(opt)}"
                                    ${checkedValues.includes(opt) ? 'checked' : ''}
                                >
                                <label for="${safeId}_${escapeHtml(opt)}">${escapeHtml(opt)}</label>
                            </div>
                        `).join('')}
                    </div>
                `;
            }
            break;
    }

    div.innerHTML = `
        <label class="${labelClass}" for="${safeId}">${escapeHtml(field.label)}</label>
        ${inputHtml}
    `;

    // Add change listener
    const inputs = div.querySelectorAll('input, textarea, select');
    inputs.forEach(input => {
        input.addEventListener('change', updateFormData);
        input.addEventListener('input', () => {
            updateFormData();
            scheduleAutoSave();
        });
    });

    if (field.generator === 'pseudo') addPseudoGenerator(div);

    return div;
}

// Update form data from inputs
function updateFormData() {
    formStructure.sections.forEach(section => {
        section.fields.forEach(field => {
            if (field.type === 'checkbox') {
                const checkboxes = document.querySelectorAll(`input[name="${field.id}"]:checked`);
                formData[field.id] = Array.from(checkboxes).map(cb => cb.value);
            } else if (field.type === 'radio') {
                const checked = document.querySelector(`input[name="${field.id}"]:checked`);
                formData[field.id] = checked ? checked.value : '';
            } else {
                const input = document.getElementById(field.id);
                if (input) {
                    formData[field.id] = input.value;
                }
            }
        });
    });

    applyFieldVisibility(document.getElementById('sections-container'), formStructure.sections, formData);
    refreshStepControls(listOpenSectionIndexes(formStructure.sections, formData));
    if (reportedSections) renderReportedProblems(false);
}

// Auto-save
function setupAutoSave() {
    document.getElementById('questionnaire-form').addEventListener('change', scheduleAutoSave);
}

function scheduleAutoSave() {
    if (isLocked) return;
    clearTimeout(autoSaveTimeout);
    autoSaveTimeout = setTimeout(autoSaveToServer, 1500);
}

// Cache local de résilience (hors ligne) — n'affiche aucun message
function saveToLocalStorage() {
    updateFormData();
    writeLocalCache(STORAGE_KEY, JSON.stringify({
        data: formData,
        submissionToken,
        wasAlreadySubmitted,
        savedAt: new Date().toISOString()
    }));
}

function postSubmission(action) {
    return api(`/form/${slug}/submit`, {
        method: 'POST',
        body: JSON.stringify({ data: keepShownAnswers(formStructure.sections, formData), submission_token: submissionToken, action })
    });
}

// Un jeton que le serveur ne connaît plus (soumission supprimée côté admin)
// est abandonné : l'envoi repart d'une soumission neuve au lieu de rester bloqué.
async function sendSubmission(action) {
    let result;
    try {
        result = await postSubmission(action);
    } catch (error) {
        if (error.status !== 404 || !submissionToken) throw error;
        submissionToken = null;
        result = await postSubmission(action);
    }
    submissionToken = result.token;
    return result;
}

// Une réponse déjà envoyée ne repart qu'au clic sur « Envoyer » : l'enregistrer
// comme brouillon la retirerait des réponses reçues. Renvoie true si la
// retouche a été gardée sur l'appareil.
function keepResubmissionLocal() {
    if (!wasAlreadySubmitted) return false;
    saveToLocalStorage();
    showAutoSaveMessage('Modification gardée sur cet appareil. Cliquez sur « Envoyer » pour la transmettre.');
    return true;
}

// Sauvegarde serveur automatique. Sérialisée : une requête à la fois, pour
// réutiliser le jeton renvoyé et ne jamais créer de soumission en double.
async function autoSaveToServer() {
    if (keepResubmissionLocal()) return;
    if (isAutoSaving) { pendingAutoSave = true; return; }
    isAutoSaving = true;
    updateFormData();
    try {
        await sendSubmission('save');
        saveToLocalStorage();
        showAutoSaveMessage('Brouillon enregistré');
    } catch (error) {
        // 409 = soumission verrouillée par l'admin, pas un problème réseau
        if (error.status === 409) {
            lockForm(error.message);
            return;
        }
        saveToLocalStorage();
        showAutoSaveMessage('Hors ligne — sauvegardé sur cet appareil');
    } finally {
        isAutoSaving = false;
        // !isLocked : ne dépend pas du reset de pendingAutoSave fait par lockForm
        if (pendingAutoSave && !isLocked) { pendingAutoSave = false; scheduleAutoSave(); }
    }
}

function showAutoSaveMessage(message) {
    const el = document.getElementById('auto-save-message');
    el.textContent = message;
    el.style.opacity = '1';
    setTimeout(() => {
        el.style.opacity = '0';
    }, 2000);
}

// Save draft to server
async function saveDraft() {
    if (isLocked) return;
    if (keepResubmissionLocal()) return;
    updateFormData();

    try {
        await sendSubmission('save');
        saveToLocalStorage();
        showAutoSaveMessage('Brouillon sauvegardé sur le serveur');

    } catch (error) {
        // 409 : le bandeau de verrouillage suffit, pas d'alert en doublon
        if (error.status === 409) { lockForm(error.message); return; }
        alert('Erreur: ' + error.message);
    }
}

// Submit form
async function submitForm(e) {
    e.preventDefault();
    if (isLocked) return;
    // Neutraliser un auto-save planifié et attendre celui éventuellement en vol :
    // garantit qu'on réutilise son jeton au lieu de créer une 2e soumission.
    clearTimeout(autoSaveTimeout);
    while (isAutoSaving) { await new Promise(r => setTimeout(r, 50)); }
    if (isLocked) return; // l'auto-save en vol a pu recevoir un 409 et verrouiller
    updateFormData();

    // Touche Entrée avant la dernière étape : avancer, ne pas envoyer
    if (hasNextStep()) {
        goToNextStep();
        return;
    }

    if (!checkRequiredFields(formStructure.sections, SCOPE_FORM)) return;

    // Confirm if already submitted
    if (wasAlreadySubmitted) {
        if (!confirm('Ce formulaire a déjà été soumis. Voulez-vous vraiment envoyer vos modifications ?')) {
            return;
        }
    }

    if (isSubmitting) return;
    isSubmitting = true;
    try {
        const result = await sendSubmission('submit');

        // Update state
        wasAlreadySubmitted = true;

        // Save to localStorage
        writeLocalCache(STORAGE_KEY, JSON.stringify({
            data: formData,
            submissionToken,
            wasAlreadySubmitted,
            savedAt: new Date().toISOString()
        }));

        removeLocalCache(STEP_STORAGE_KEY);

        // Show success
        document.getElementById('form-view').classList.add('hidden');
        document.getElementById('success-message').textContent = result.message;
        document.getElementById('success-view').classList.remove('hidden');

    } catch (error) {
        if (error.status === 409) { lockForm(error.message); return; }
        alert('Erreur: ' + error.message);
    } finally {
        isSubmitting = false;
    }
}

// Event listeners
document.getElementById('save-draft-btn').addEventListener('click', saveDraft);
document.getElementById('questionnaire-form').addEventListener('submit', submitForm);
// Revenir en arrière abandonne le signalement de l'étape quittée.
document.getElementById('prev-step-btn').addEventListener('click', () => {
    reportedSections = null;
    renderReportedProblems(false);
});

// Init
loadForm();
