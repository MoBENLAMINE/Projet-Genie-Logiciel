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

// T04.3 : 404 si la prestation n'existe pas, 403 si elle appartient à un autre garage.
async function controlerPropriete(res, idPrestation, garageId) {
  const { rows } = await pool.query('SELECT garage_id FROM prestation WHERE id = $1', [idPrestation]);
  if (rows.length === 0) {
    res.status(404).json({ erreur: 'Prestation introuvable.' });
    return false;
  }
  if (rows[0].garage_id !== garageId) {
    res.status(403).json({ erreur: "Cette prestation appartient à un autre garage." });
    return false;
  }
  return true;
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
    if (!(await controlerPropriete(res, req.params.id, garageId))) return undefined;
    const { rows } = await pool.query(
      `UPDATE prestation SET type = $3, duree_min = $4, prix_mad = $5
       WHERE id = $1 AND garage_id = $2
       RETURNING id, type, duree_min, prix_mad`,
      [req.params.id, garageId, req.body.type, Number(req.body.duree_min), Number(req.body.prix_mad)]
    );
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// T04.3 : suppression limitée aux prestations du garage du compte connecté.
// (La règle « refuser si rendez-vous à venir » (T04.4) dépend de la table rendez_vous, prévue au Sprint 2.)
router.delete('/:id', async (req, res, next) => {
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return sansGarage(res);
    if (!(await controlerPropriete(res, req.params.id, garageId))) return undefined;
    await pool.query('DELETE FROM prestation WHERE id = $1 AND garage_id = $2', [req.params.id, garageId]);
    return res.status(204).end();
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
