// Middleware de vérification du jeton (T02.2 : vérification du jeton et contrôle de rôle).
// Le jeton est signé (HS256) et stocké dans le cookie « jeton ».
'use strict';

const jwt = require('jsonwebtoken');

function verifierJeton(req, res, next) {
  const jeton = req.cookies && req.cookies.jeton;
  if (!jeton) {
    return res.status(401).json({ erreur: 'Connexion requise.' });
  }
  try {
    const charge = jwt.verify(jeton, process.env.JWT_SECRET);
    req.utilisateur = { id: charge.sub, role: charge.role };
    return next();
  } catch (err) {
    return res.status(401).json({ erreur: 'Connexion requise.' });
  }
}

// Contrôle de rôle : à utiliser après verifierJeton.
function exigerRole(...roles) {
  return function (req, res, next) {
    if (!req.utilisateur || !roles.includes(req.utilisateur.role)) {
      return res.status(403).json({ erreur: 'Accès refusé.' });
    }
    return next();
  };
}

module.exports = { verifierJeton, exigerRole };
