// Contrôle de la configuration au démarrage (T19.2) : les secrets viennent de l'environnement ou d'un
// fichier .env local (jamais versionné). Ce module ne journalise jamais la valeur d'une variable.
'use strict';

const VARIABLES_REQUISES = ['DATABASE_URL', 'JWT_SECRET'];
const LONGUEUR_MIN_JWT_SECRET = 32;

// Renvoie la liste des problèmes de configuration (vide si tout est correct).
function problemesDeConfiguration(env = process.env) {
  const problemes = [];
  for (const nom of VARIABLES_REQUISES) {
    if (!env[nom] || !String(env[nom]).trim()) {
      problemes.push(`${nom} est absente ou vide`);
    }
  }
  if (env.JWT_SECRET && env.JWT_SECRET.length < LONGUEUR_MIN_JWT_SECRET) {
    problemes.push(`JWT_SECRET doit compter au moins ${LONGUEUR_MIN_JWT_SECRET} caractères`);
  }
  return problemes;
}

module.exports = { problemesDeConfiguration, VARIABLES_REQUISES, LONGUEUR_MIN_JWT_SECRET };
