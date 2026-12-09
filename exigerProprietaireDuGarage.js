const pool = require('../db');

// T03.3 : refuse l'accès à un garage qui n'appartient pas à l'utilisateur du jeton (403).
async function exigerProprietaireDuGarage(req, res, next) {
  try {
    const { rows } = await pool.query(
      'SELECT utilisateur_id FROM garage WHERE id = $1',
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ erreur: 'garage introuvable' });
    }
    if (rows[0].utilisateur_id !== req.utilisateur.id) {
      return res.status(403).json({ erreur: 'accès refusé' });
    }
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { exigerProprietaireDuGarage };
