const express = require('express');
const router = express.Router();
const db = require('../../database');

// Récupérer un formulaire par son slug
router.get('/form/:slug', (req, res) => {
  const { slug } = req.params;

  // Validation du slug
  if (!/^[a-zA-Z0-9_-]+$/.test(slug)) {
    return res.status(400).json({ error: 'Slug invalide' });
  }

  const form = db.prepare('SELECT id, title, slug, structure, status FROM forms WHERE slug = ?').get(slug);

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
    structure: JSON.parse(form.structure)
  });
});

module.exports = router;
