const db = require('../database');
const { generateSubmissionToken } = require('../utils/submission-token');

function findByToken(formId, token) {
  return db.prepare('SELECT * FROM submissions WHERE token = ? AND form_id = ?').get(token, formId);
}

function findLatest(formId) {
  return db.prepare('SELECT * FROM submissions WHERE form_id = ? ORDER BY updated_at DESC LIMIT 1').get(formId);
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

module.exports = { findByToken, findLatest, create, update };
