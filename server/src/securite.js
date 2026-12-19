// En-têtes de sécurité (helmet) et partage des ressources entre origines (CORS) : T19.1.
// Les origines autorisées viennent de CORS_ORIGINE, liste séparée par des virgules.
// Sans CORS_ORIGINE, aucune origine étrangère n'est autorisée (même origine uniquement).
'use strict';

const helmet = require('helmet');
const cors = require('cors');

// 'https://a.fr, https://b.fr' -> ['https://a.fr', 'https://b.fr']
function originesDepuisEnv(valeur) {
  return String(valeur || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

function configurerSecurite(app, { origines = originesDepuisEnv(process.env.CORS_ORIGINE) } = {}) {
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: origines, credentials: true }));
  return app;
}

module.exports = { configurerSecurite, originesDepuisEnv };
