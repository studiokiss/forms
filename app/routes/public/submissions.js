const express = require('express');
const router = express.Router();
const db = require('../../database');
const discord = require('../../services/discord');
const submissions = require('../../services/submissions');
const { isSubmissionToken } = require('../../utils/submission-token');
const { findAnswersError } = require('../../utils/answers-validation');
const { readSubmissionPseudo } = require('../../services/respondent-names');

const ADMIN_LOCKED_STATUSES = ['validated', 'archived'];
const LOCKED_SUBMISSION_ERROR = 'Cette soumission a été validée par Studio Kiss et ne peut plus être modifiée. Contactez-nous pour la rouvrir.';
const SUBMISSION_NOT_FOUND_ERROR = 'Soumission non trouvée';
const SUBMISSION_TOKEN_HEADER = 'X-Submission-Token';
const LEGACY_SUBMISSION_ID_ERROR = 'Cette page est obsolète : rechargez-la pour continuer.';

// Les identifiants numériques se suivent et sont donc énumérables : toute
// requête publique qui en porte un est refusée, y compris celles d'une page
// restée ouverte avec l'ancien client.
function carriesLegacySubmissionId(params) {
  return params.submission_id !== undefined;
}

function toPublicSubmission(submission) {
  return {
    token: submission.token,
    data: JSON.parse(submission.data),
    status: submission.status,
    updated_at: submission.updated_at
  };
}

function opensProject(form, projectSlug) {
  return typeof projectSlug === 'string' && form.project_slug !== null && projectSlug === form.project_slug;
}

// Récupérer une soumission existante (pour continuer à remplir)
router.get('/form/:slug/submission', (req, res) => {
  const { slug } = req.params;
  const { project_slug: projectSlug } = req.query;
  // Le jeton voyage en en-tête : une URL finit dans les journaux d'accès.
  const token = req.get(SUBMISSION_TOKEN_HEADER);

  // Validation du slug
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  if (carriesLegacySubmissionId(req.query) || req.query.submission_token !== undefined) {
    return res.status(400).json({ error: LEGACY_SUBMISSION_ID_ERROR });
  }

  if (token !== undefined && !isSubmissionToken(token)) {
    return res.status(400).json({ error: 'Jeton de soumission invalide' });
  }

  const form = db.prepare(`
    SELECT f.id, p.slug AS project_slug
    FROM forms f LEFT JOIN projects p ON p.id = f.project_id
    WHERE f.slug = ?
  `).get(slug);
  if (!form) {
    return res.status(404).json({ error: 'Formulaire non trouvé' });
  }

  // Sans jeton (reprise depuis un autre appareil, sans localStorage) : la
  // soumission du formulaire, réservée à qui présente le slug de son projet —
  // sous le modèle "1 client par projet", le lien projet fait office d'accès.
  // Le seul slug du formulaire (lien /f/) ne suffit pas, et un slug de projet
  // absent ou faux répond comme un formulaire sans soumission. Dès qu'un
  // formulaire compte plusieurs répondants, le lien projet ne rend plus rien :
  // il donnerait à lire et à réécrire la réponse de quelqu'un d'autre.
  if (token === undefined) {
    const latest = opensProject(form, projectSlug) ? submissions.findOnlyOne(form.id) : null;
    return res.json(latest ? toPublicSubmission(latest) : null);
  }

  const submission = submissions.findByToken(form.id, token);
  if (!submission) {
    return res.status(404).json({ error: SUBMISSION_NOT_FOUND_ERROR });
  }

  res.json(toPublicSubmission(submission));
});

function validateSubmitBody(body) {
  const { data, submission_token: token, action } = body;

  const answersError = findAnswersError(data);
  if (answersError) {
    return answersError;
  }
  if (carriesLegacySubmissionId(body)) {
    return LEGACY_SUBMISSION_ID_ERROR;
  }
  if (token != null && !isSubmissionToken(token)) {
    return 'Jeton de soumission invalide';
  }
  if (action && !['save', 'submit'].includes(action)) {
    return 'Action invalide';
  }
  return null;
}

// Notification Discord après la réponse HTTP : fire-and-forget,
// l'envoi ne conditionne jamais le résultat de la soumission.
function notifyProjectOfSubmission(form, data, isUpdate) {
  const project = db.prepare('SELECT name, discord_webhook FROM projects WHERE id = ?').get(form.project_id);
  if (project && project.discord_webhook) {
    discord.notifySubmission({
      webhookUrl: project.discord_webhook,
      projectName: project.name,
      formTitle: form.title,
      respondentName: readSubmissionPseudo(JSON.parse(form.structure), data),
      isUpdate
    });
  }
}

function submitMessage(action, wasAlreadySubmitted) {
  if (action !== 'submit') return 'Brouillon sauvegardé';
  return wasAlreadySubmitted
    ? 'Vos modifications ont été enregistrées. Studio Kiss sera notifié de ces changements.'
    : 'Votre formulaire a été soumis avec succès !';
}

function toSubmitResponse(submission, action, wasAlreadySubmitted) {
  return {
    token: submission.token,
    status: submission.status,
    updated_at: submission.updated_at,
    was_already_submitted: wasAlreadySubmitted,
    message: submitMessage(action, wasAlreadySubmitted)
  };
}

// Soumettre / sauvegarder un formulaire
router.post('/form/:slug/submit', (req, res) => {
  const { slug } = req.params;
  const { data, submission_token: token, action } = req.body; // action: 'save' ou 'submit'

  // Validation du slug
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  const bodyError = validateSubmitBody(req.body);
  if (bodyError) {
    return res.status(400).json({ error: bodyError });
  }

  const form = db.prepare('SELECT id, title, status, project_id, structure FROM forms WHERE slug = ?').get(slug);

  if (!form) {
    return res.status(404).json({ error: 'Formulaire non trouvé' });
  }

  if (form.status !== 'active') {
    return res.status(403).json({ error: 'Ce formulaire n\'est plus disponible' });
  }

  const existing = token ? submissions.findByToken(form.id, token) : null;
  if (token && !existing) {
    return res.status(404).json({ error: SUBMISSION_NOT_FOUND_ERROR });
  }

  // validated/archived sont posés par l'admin : le client ne peut ni
  // écraser les données ni rétrograder le statut. Déverrouillage côté
  // admin uniquement (remettre la soumission en 'submitted').
  if (existing && ADMIN_LOCKED_STATUSES.includes(existing.status)) {
    return res.status(409).json({ error: LOCKED_SUBMISSION_ERROR });
  }

  const dataJson = JSON.stringify(data);
  const newStatus = action === 'submit' ? 'submitted' : 'draft';
  const wasAlreadySubmitted = existing ? existing.status === 'submitted' : false;
  const submission = existing
    ? submissions.update(existing, dataJson, newStatus)
    : submissions.create(form.id, dataJson, newStatus);

  res.json(toSubmitResponse(submission, action, wasAlreadySubmitted));

  if (action === 'submit' && form.project_id) {
    notifyProjectOfSubmission(form, data, wasAlreadySubmitted);
  }
});

module.exports = router;
