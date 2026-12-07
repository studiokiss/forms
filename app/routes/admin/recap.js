const express = require('express');
const router = express.Router();
const { authMiddleware, parseId } = require('./auth');
const { findFormRecap, listRecapForms } = require('../../services/recap');
const { buildSummary } = require('../../services/recap-summary');

const INCLUDE_DRAFTS_VALUES = { 0: false, 1: true };

// Formulaires proposés dans la section Récap, avec leurs réponses envoyées.
router.get('/recap/forms', authMiddleware, (req, res) => {
  res.json(listRecapForms());
});

// Récap des réponses d'un formulaire. Par défaut seules les soumissions
// envoyées comptent ; ?include_drafts=1 ajoute les brouillons.
router.get('/forms/:id/recap', authMiddleware, (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalide' });

  const { include_drafts: includeDraftsParam = '0' } = req.query;
  if (!Object.hasOwn(INCLUDE_DRAFTS_VALUES, includeDraftsParam)) {
    return res.status(400).json({ error: 'Paramètre include_drafts invalide (0 ou 1 attendu)' });
  }

  const recap = findFormRecap(id, INCLUDE_DRAFTS_VALUES[includeDraftsParam]);
  if (!recap) return res.status(404).json({ error: 'Formulaire non trouvé' });
  res.json({ ...recap, summary: buildSummary(recap.form.title, recap) });
});

module.exports = router;
