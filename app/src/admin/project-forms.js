import { escapeHtml } from './utils.js';

const COPIED_LABEL_DURATION_MS = 2000;

function renderFormStatusBadge(status) {
    return status === 'active'
        ? '<span class="badge badge-sm badge-validated">Publié</span>'
        : '<span class="badge badge-sm badge-draft">Brouillon</span>';
}

function renderProjectForm(form) {
    const formPath = `/f/${encodeURIComponent(form.slug)}`;
    return `
        <li class="project-form">
            <span class="project-form-title">${escapeHtml(form.title)}</span>
            ${renderFormStatusBadge(form.status)}
            <span class="project-form-meta">${parseInt(form.submissions_count) || 0} soumission(s)</span>
            <span class="project-form-actions">
                <a href="#recap/${parseInt(form.id)}" class="btn btn-xs btn-ghost">Récap</a>
                <a href="${formPath}" target="_blank" class="btn btn-xs btn-ghost">Ouvrir</a>
                <button type="button" class="btn btn-xs btn-ghost" data-form-path="${escapeHtml(formPath)}" onclick="copyFormLink(this)">Copier le lien</button>
            </span>
        </li>
    `;
}

function renderProjectForms(project) {
    if (project.forms.length === 0) {
        return '<p class="project-forms-empty">Aucun formulaire dans ce projet.</p>';
    }
    return `<ul class="project-forms">${project.forms.map(renderProjectForm).join('')}</ul>`;
}

async function copyFormLink(button) {
    const link = window.location.origin + button.dataset.formPath;
    try {
        await navigator.clipboard.writeText(link);
    } catch (error) {
        window.prompt('Le navigateur a refusé la copie automatique. Copiez le lien :', link);
        return;
    }
    const initialLabel = button.textContent;
    button.textContent = 'Lien copié';
    setTimeout(() => { button.textContent = initialLabel; }, COPIED_LABEL_DURATION_MS);
}

export { renderProjectForms, copyFormLink };
