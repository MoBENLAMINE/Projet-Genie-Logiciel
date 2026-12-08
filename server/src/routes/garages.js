// Profil du garage (US03 : T03.2 et T03.3).
// Le garage modifié est toujours celui du compte connecté : on ne peut pas viser le garage d'un autre compte.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');

const router = express.Router();

// Les champs obligatoires (BF2) : tout sauf le téléphone.
const CHAMPS_OBLIGATOIRES = ['nom', 'adresse', 'ville', 'horaires'];

function valider(corps) {
  const manquants = CHAMPS_OBLIGATOIRES.filter(
    (c) => typeof corps[c] !== 'string' || corps[c].trim() === ''
  );
  if (manquants.length > 0) {
    return { erreur: `Champs obligatoires manquants : ${manquants.join(', ')}.` };
  }
  return null;
}

// PUT /garages/moi : création à la première sauvegarde, puis modification (T03.2).
router.put('/moi', verifierJeton, exigerRole('garage'), async (req, res, next) => {
  const erreur = valider(req.body || {});
  if (erreur) {
    return res.status(400).json(erreur);
  }
  const { nom, adresse, ville, horaires } = req.body;
  const telephone = req.body.telephone ? String(req.body.telephone).trim() : null;
  try {
    // Un seul garage par compte (contrainte UNIQUE sur utilisateur_id) : on insère ou on met à jour.
    const { rows } = await pool.query(
      `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, telephone)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (utilisateur_id) DO UPDATE
         SET nom = EXCLUDED.nom, adresse = EXCLUDED.adresse, ville = EXCLUDED.ville,
             horaires = EXCLUDED.horaires, telephone = EXCLUDED.telephone
       RETURNING id, nom, adresse, ville, horaires, telephone, statut`,
      [req.utilisateur.id, nom.trim(), adresse.trim(), ville.trim(), horaires.trim(), telephone]
    );
    return res.status(200).json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

// Contrôle de propriété (T03.3) : retourne l'identifiant du garage du compte connecté, ou null.
// Toutes les routes de prestations passent par là avant de toucher aux données.
async function garageDuCompte(utilisateurId) {
  const { rows } = await pool.query('SELECT id FROM garage WHERE utilisateur_id = $1', [utilisateurId]);
  return rows.length > 0 ? rows[0].id : null;
}

module.exports = { router, garageDuCompte };
