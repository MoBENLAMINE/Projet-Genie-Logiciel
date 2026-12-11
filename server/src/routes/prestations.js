// Prestations du garage (US04 : T04.2 et T04.3).
// Routes GET, POST, PUT et DELETE /prestations. Chaque route vérifie que la prestation appartient au garage du compte.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');
const { garageDuCompte } = require('./garages');

const router = express.Router();
router.use(verifierJeton, exigerRole('garage'));

const TYPES = ['vidange', 'freins', 'diagnostic', 'revision'];

// Validation (BF3) : type connu, durée multiple de 30 minutes et positive, prix positif ou nul.
function valider(corps) {
  if (!TYPES.includes(corps.type)) {
    return `Type inconnu. Valeurs possibles : ${TYPES.join(', ')}.`;
  }
  const duree = Number(corps.duree_min);
  if (!Number.isInteger(duree) || duree <= 0 || duree % 30 !== 0) {
    return 'La durée doit être un multiple de 30 minutes.';
  }
  const prix = Number(corps.prix_mad);
  if (corps.prix_mad === undefined || corps.prix_mad === null || corps.prix_mad === '' || Number.isNaN(prix) || prix < 0) {
    return 'Le prix doit être un nombre positif ou nul.';
  }
  return null;
}

// Réponse commune quand le garage du compte n'existe pas encore.
function sansGarage(res) {
  return res.status(409).json({ erreur: "Créez d'abord le profil de votre garage." });
}

router.get('/', async (req, res, next) => {
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return sansGarage(res);
    const { rows } = await pool.query(
      'SELECT id, type, duree_min, prix_mad FROM prestation WHERE garage_id = $1 ORDER BY id',
      [garageId]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req, res, next) => {
  const erreur = valider(req.body || {});
  if (erreur) return res.status(400).json({ erreur });
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return sansGarage(res);
    const { rows } = await pool.query(
      `INSERT INTO prestation (garage_id, type, duree_min, prix_mad)
       VALUES ($1, $2, $3, $4) RETURNING id, type, duree_min, prix_mad`,
      [garageId, req.body.type, Number(req.body.duree_min), Number(req.body.prix_mad)]
    );
    return res.status(201).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// T04.3 : on ne modifie que si la prestation appartient au garage du compte connecté.
router.put('/:id', async (req, res, next) => {
  const erreur = valider(req.body || {});
  if (erreur) return res.status(400).json({ erreur });
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return sansGarage(res);
    const { rows } = await pool.query(
      `UPDATE prestation SET type = $3, duree_min = $4, prix_mad = $5
       WHERE id = $1 AND garage_id = $2
       RETURNING id, type, duree_min, prix_mad`,
      [req.params.id, garageId, req.body.type, Number(req.body.duree_min), Number(req.body.prix_mad)]
    );
    if (rows.length === 0) return res.status(404).json({ erreur: 'Prestation introuvable.' });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// T04.3 : suppression limitée aux prestations du garage du compte connecté.
// T04.4 : refus (409) si la prestation a un rendez-vous à venir.
router.delete('/:id', async (req, res, next) => {
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return sansGarage(res);
    const { rows: avenir } = await pool.query(
      `SELECT 1 FROM rendez_vous r
         JOIN prestation p ON p.id = r.prestation_id
        WHERE r.prestation_id = $1 AND p.garage_id = $2
          AND r.statut = 'a_venir' AND r.debut > NOW()
        LIMIT 1`,
      [req.params.id, garageId]
    );
    if (avenir.length > 0) {
      return res.status(409).json({ erreur: 'Cette prestation a un rendez-vous à venir.' });
    }
    const { rowCount } = await pool.query(
      'DELETE FROM prestation WHERE id = $1 AND garage_id = $2',
      [req.params.id, garageId]
    );
    if (rowCount === 0) return res.status(404).json({ erreur: 'Prestation introuvable.' });
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
