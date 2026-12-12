// Disponibilités du garage (US05 : T05.2).
// Route POST /creneaux/ouvrir : génère des créneaux de 30 minutes entre deux dates.
// Les créneaux déjà existants ne sont pas modifiés (ON CONFLICT DO NOTHING), donc réouvrir une plage est sans effet.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');
const { garageDuCompte } = require('./garages');

const router = express.Router();
router.use(verifierJeton, exigerRole('garage'));

// Format attendu : AAAA-MM-JJTHH:MM, à 00 ou 30 minutes.
const FORMAT_CRENEAU = /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30)$/;
const DUREE_MAX_JOURS = 31;

// Validation : deux dates bien formées, alignées sur 30 minutes, fin après début, plage de 31 jours au plus.
function valider(corps) {
  const { debut, fin } = corps;
  if (typeof debut !== 'string' || typeof fin !== 'string' || !FORMAT_CRENEAU.test(debut) || !FORMAT_CRENEAU.test(fin)) {
    return 'Les dates doivent être au format AAAA-MM-JJTHH:MM, à 00 ou 30 minutes.';
  }
  const d = Date.parse(`${debut}:00Z`);
  const f = Date.parse(`${fin}:00Z`);
  if (Number.isNaN(d) || Number.isNaN(f) || f <= d) {
    return 'La fin doit être après le début.';
  }
  if ((f - d) / 86400000 > DUREE_MAX_JOURS) {
    return `La plage ne peut pas dépasser ${DUREE_MAX_JOURS} jours.`;
  }
  return null;
}

router.post('/ouvrir', async (req, res, next) => {
  const erreur = valider(req.body || {});
  if (erreur) return res.status(400).json({ erreur });
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) {
      return res.status(409).json({ erreur: "Créez d'abord le profil de votre garage." });
    }
    const { rows } = await pool.query(
      `INSERT INTO creneau (garage_id, debut)
       SELECT $1, g FROM generate_series($2::timestamp, $3::timestamp - interval '30 minutes', interval '30 minutes') AS g
       ON CONFLICT (garage_id, debut) DO NOTHING
       RETURNING id`,
      [garageId, req.body.debut, req.body.fin]
    );
    return res.status(201).json({ ajoutes: rows.length });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
