// Session du site : GET /auth/moi indique qui est connecté.
// Le cookie « jeton » est HttpOnly : la page ne peut pas le lire, elle doit demander au serveur.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton } = require('../middleware/verifierJeton');

const router = express.Router();

router.get('/moi', verifierJeton, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, nom, email, role FROM utilisateur WHERE id = $1',
      [req.utilisateur.id]
    );
    // Le jeton peut survivre à la suppression du compte.
    if (rows.length === 0) return res.status(401).json({ erreur: 'Connexion requise.' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
