// Validation des garages par l'administrateur (écran « Garages à valider » de la maquette 2027).
// Toutes les routes exigent un jeton signé avec le rôle « administrateur ». Aucune inscription publique ne donne ce rôle.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');

const router = express.Router();

const STATUTS = ['en_attente', 'valide', 'refuse'];

// GET /admin/garages?statut=en_attente : liste des fiches garage avec le compte du garagiste.
router.get('/garages', verifierJeton, exigerRole('administrateur'), async (req, res, next) => {
  const statut = typeof req.query.statut === 'string' ? req.query.statut.trim() : '';
  if (statut && !STATUTS.includes(statut)) {
    return res.status(400).json({ erreur: `Statut inconnu : ${STATUTS.join(', ')}.` });
  }
  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.nom, g.adresse, g.ville, g.horaires, g.telephone, g.statut,
              u.email AS email_garagiste
         FROM garage g
         JOIN utilisateur u ON u.id = g.utilisateur_id
        WHERE ($1::text IS NULL OR g.statut = $1)
        ORDER BY g.statut, g.nom, g.id`,
      [statut || null]
    );
    return res.status(200).json(rows);
  } catch (err) {
    return next(err);
  }
});

// PATCH /admin/garages/:id/statut : valider, refuser ou remettre en attente une fiche garage.
router.patch('/garages/:id/statut', verifierJeton, exigerRole('administrateur'), async (req, res, next) => {
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    return res.status(400).json({ erreur: 'Identifiant de garage invalide.' });
  }
  const statut = req.body && req.body.statut;
  if (!STATUTS.includes(statut)) {
    return res.status(400).json({ erreur: `Statut inconnu : ${STATUTS.join(', ')}.` });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE garage SET statut = $2 WHERE id = $1
       RETURNING id, nom, adresse, ville, horaires, telephone, statut`,
      [Number(req.params.id), statut]
    );
    if (rows.length === 0) return res.status(404).json({ erreur: 'Garage introuvable.' });
    return res.status(200).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
