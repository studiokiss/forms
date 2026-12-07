const { nanoid } = require('./nanoid');

// 32 caractères sur un alphabet de 64 symboles : 192 bits d'entropie.
const TOKEN_LENGTH = 32;
const TOKEN_PATTERN = new RegExp(`^[A-Za-z0-9_-]{${TOKEN_LENGTH}}$`);

function generateSubmissionToken() {
  return nanoid(TOKEN_LENGTH);
}

function isSubmissionToken(value) {
  return typeof value === 'string' && TOKEN_PATTERN.test(value);
}

// Idempotente : n'ajoute la colonne que si elle manque et ne dote que les
// lignes sans jeton, l'index unique étant posé une fois toutes les lignes dotées.
function migrateSubmissionTokens(db) {
  const hasTokenColumn = db.prepare('PRAGMA table_info(submissions)').all()
    .some(column => column.name === 'token');

  db.transaction(() => {
    if (!hasTokenColumn) {
      db.exec('ALTER TABLE submissions ADD COLUMN token TEXT');
    }
    const setToken = db.prepare('UPDATE submissions SET token = ? WHERE id = ?');
    const withoutToken = db.prepare('SELECT id FROM submissions WHERE token IS NULL').all();
    for (const submission of withoutToken) {
      setToken.run(generateSubmissionToken(), submission.id);
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_token ON submissions(token)');
  })();
}

module.exports = { generateSubmissionToken, isSubmissionToken, migrateSubmissionTokens };
