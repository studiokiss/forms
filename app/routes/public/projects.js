const express = require('express');
const router = express.Router();
const db = require('../../database');
const { findAnswersError } = require('../../utils/answers-validation');

// Récupérer un projet par son slug (avec formulaires et données partagées)
router.get('/project/:slug', (req, res) => {
  const { slug } = req.params;

  // Validation du slug (alphanum + tirets uniquement)
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  const project = db.prepare(`
    SELECT id, name, slug, shared_sections, style, logo
    FROM projects
    WHERE slug = ?
  `).get(slug);

  if (!project) {
    return res.status(404).json({ error: 'Projet non trouvé' });
  }

  // Instances actives du projet, dans l'ordre (source de vérité : project_id + position)
  const formsWithStatus = db.prepare(`
    SELECT id, title, slug, status
    FROM forms
    WHERE project_id = ? AND status = 'active'
    ORDER BY position ASC
  `).all(project.id).map(form => {
    const submission = db.prepare(`
      SELECT status FROM submissions WHERE form_id = ? ORDER BY updated_at DESC LIMIT 1
    `).get(form.id);
    return { ...form, submission_status: submission?.status || null };
  });

  // Récupérer les données partagées
  const projectData = db.prepare(`
    SELECT data FROM project_data WHERE project_id = ?
  `).get(project.id);

  res.json({
    id: project.id,
    name: project.name,
    slug: project.slug,
    style: project.style || 'google',
    logo: project.logo || null,
    shared_sections: JSON.parse(project.shared_sections || '[]'),
    shared_data: projectData ? JSON.parse(projectData.data) : {},
    forms: formsWithStatus
  });
});

// Sauvegarder les données partagées du projet
router.post('/project/:slug/shared-data', (req, res) => {
  const { slug } = req.params;
  const { data } = req.body;

  // Validation du slug
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  const dataError = findAnswersError(data);
  if (dataError) {
    return res.status(400).json({ error: dataError });
  }

  const project = db.prepare('SELECT id FROM projects WHERE slug = ?').get(slug);
  if (!project) {
    return res.status(404).json({ error: 'Projet non trouvé' });
  }

  const existing = db.prepare('SELECT id FROM project_data WHERE project_id = ?').get(project.id);
  const dataJson = JSON.stringify(data);

  if (existing) {
    db.prepare(`
      UPDATE project_data SET data = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ?
    `).run(dataJson, project.id);
  } else {
    db.prepare(`
      INSERT INTO project_data (project_id, data) VALUES (?, ?)
    `).run(project.id, dataJson);
  }

  res.json({ success: true });
});

module.exports = router;
