const rateLimit = require('express-rate-limit');

const WINDOW_MS = 60 * 60 * 1000;
const FINAL_SUBMIT_MAX = 30;
// La sauvegarde automatique part à chaque pause de saisie : un seul répondant
// en émet plusieurs dizaines par formulaire, et plusieurs répondants peuvent
// partager une IP. Le plafond des brouillons est donc dix fois celui des envois.
const DRAFT_SAVE_MAX = 300;

// Deux compteurs par IP : les brouillons n'entament pas le quota de l'envoi
// final. À monter après express.json(), l'aiguillage lisant req.body.action.
function createSubmitRateLimiter({ skip }) {
  const limiterOptions = { windowMs: WINDOW_MS, skip, standardHeaders: true, legacyHeaders: false };
  const finalSubmitLimiter = rateLimit({
    ...limiterOptions,
    max: FINAL_SUBMIT_MAX,
    message: { error: 'Trop de soumissions, réessayez plus tard' }
  });
  const draftSaveLimiter = rateLimit({
    ...limiterOptions,
    max: DRAFT_SAVE_MAX,
    message: { error: 'Trop de sauvegardes, réessayez plus tard' }
  });

  return (req, res, next) => {
    const isFinalSubmit = req.body && req.body.action === 'submit';
    return isFinalSubmit ? finalSubmitLimiter(req, res, next) : draftSaveLimiter(req, res, next);
  };
}

module.exports = { createSubmitRateLimiter, FINAL_SUBMIT_MAX, DRAFT_SAVE_MAX };
