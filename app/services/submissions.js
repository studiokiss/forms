const db = require('../database');
const { generateSubmissionToken } = require('../utils/submission-token');

function findByToken(formId, token) {
  return db.prepare('SELECT * FROM submissions WHERE token = ? AND form_id = ?').get(token, formId);
}

// La soumission d'un formulaire à répondant unique ; undefined s'il n'en a
// aucune ou s'il en a plusieurs (aucune ne peut alors être attribuée).
function findOnlyOne(formId) {
  const candidates = db.prepare('SELECT * FROM submissions WHERE form_id = ? LIMIT 2').all(formId);
  return candidates.length === 1 ? candidates[0] : undefined;
}

function create(formId, dataJson, status) {
  const token = generateSubmissionToken();
  db.prepare(`
    INSERT INTO submissions (form_id, data, status, token)
    VALUES (?, ?, ?, ?)
  `).run(formId, dataJson, status, token);
  return findByToken(formId, token);
}

function update(submission, dataJson, status) {
  db.prepare(`
    UPDATE submissions
    SET data = ?, status = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(dataJson, status, submission.id);
  return findByToken(submission.form_id, submission.token);
}

module.exports = { findByToken, findOnlyOne, create, update };
