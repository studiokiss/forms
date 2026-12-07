// Les plafonds de requêtes sont montés sur un préfixe exact (/api/admin/login,
// /api/form/:slug/submit), alors que le routeur d'Express sert aussi
// /api/admin//login : un chemin à barres obliques doublées atteindrait la
// route sans passer par son plafond. Aucun client légitime n'en émet.
function rejectAmbiguousPath(req, res, next) {
  if (req.path.includes('//')) {
    return res.status(404).json({ error: 'Not found' });
  }
  next();
}

module.exports = { rejectAmbiguousPath };
