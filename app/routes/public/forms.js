const express = require('express');
const router = express.Router();
const db = require('../../database');

const PROJECT_LOGO_PATH_PATTERN = /^\/uploads\/logos\/[A-Za-z0-9._-]+$/;

// projects.logo est modifiable tel quel par PUT /admin/projects : seul un
// fichier du dossier des logos est exposé, et sans logo rien du projet ne sort.
function toPublicFormProject(form) {
  if (!form.project_logo || !PROJECT_LOGO_PATH_PATTERN.test(form.project_logo)) return null;
  return { name: form.project_name, logo: form.project_logo };
}

// Récupérer un formulaire par son slug
router.get('/form/:slug', (req, res) => {
  const { slug } = req.params;

  // Validation du slug
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  const form = db.prepare(`
    SELECT f.id, f.title, f.slug, f.structure, f.status,
           p.name AS project_name, p.logo AS project_logo
    FROM forms f LEFT JOIN projects p ON p.id = f.project_id
    WHERE f.slug = ?
  `).get(slug);

  if (!form) {
    return res.status(404).json({ error: 'Formulaire non trouvé' });
  }

  if (form.status !== 'active') {
    return res.status(403).json({ error: 'Ce formulaire n\'est plus disponible' });
  }

  res.json({
    id: form.id,
    title: form.title,
    slug: form.slug,
    structure: JSON.parse(form.structure),
    project: toPublicFormProject(form)
  });
});

module.exports = router;
