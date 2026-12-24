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

// GET /garages/moi : fiche du garage du compte connecté, quel que soit son statut (écran « Profil du garage »).
router.get('/moi', verifierJeton, exigerRole('garage'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, nom, adresse, ville, horaires, telephone, statut FROM garage WHERE utilisateur_id = $1',
      [req.utilisateur.id]
    );
    if (rows.length === 0) return res.status(404).json({ erreur: "Vous n'avez pas encore créé le profil de votre garage." });
    return res.json(rows[0]);
  } catch (err) {
    return next(err);
  }
});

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

// ---- Recherche et comparaison de garages (US07 : T07.1 et T08.1, US08 : T08.2) ----
// Routes publiques : un client peut chercher sans compte. Seuls les garages validés apparaissent.

const TYPES_PRESTATION = ['vidange', 'freins', 'diagnostic', 'revision'];
const COMPARAISON_MAX = 3;
const VILLE_MAX = 100;

// T08.2 : premier créneau libre futur d'un garage, au format AAAA-MM-JJTHH:MM, ou null.
// Utilise l'index partiel ix_creneau_libre (garage_id, debut) WHERE statut = 'libre'.
async function premierCreneauLibre(garageId) {
  const { rows } = await pool.query(
    `SELECT to_char(MIN(debut), 'YYYY-MM-DD"T"HH24:MI') AS debut
       FROM creneau
      WHERE garage_id = $1 AND statut = 'libre' AND debut > now()::timestamp`,
    [garageId]
  );
  return rows[0].debut;
}

// Regroupe les lignes garage/prestation (jointure) en un garage avec sa liste de prestations.
function regrouperParGarage(lignes) {
  const garages = new Map();
  for (const l of lignes) {
    if (!garages.has(l.id)) {
      garages.set(l.id, {
        id: l.id,
        nom: l.nom,
        adresse: l.adresse,
        ville: l.ville,
        horaires: l.horaires,
        telephone: l.telephone,
        prestations: [],
      });
    }
    garages.get(l.id).prestations.push({ id: l.prestation_id, type: l.type, duree_min: l.duree_min, prix_mad: l.prix_mad });
  }
  return [...garages.values()];
}

// GET /garages?ville=&prestation= : recherche par ville et par type de prestation (T07.1).
// Requête préparée (paramètres $1, $2) et jointure garage-prestation ; les filtres sont facultatifs.
router.get('/', async (req, res, next) => {
  const ville = typeof req.query.ville === 'string' ? req.query.ville.trim() : '';
  const prestation = typeof req.query.prestation === 'string' ? req.query.prestation.trim() : '';
  if (ville.length > VILLE_MAX) {
    return res.status(400).json({ erreur: `La ville ne peut pas dépasser ${VILLE_MAX} caractères.` });
  }
  if (prestation && !TYPES_PRESTATION.includes(prestation)) {
    return res.status(400).json({ erreur: `Type de prestation inconnu : ${TYPES_PRESTATION.join(', ')}.` });
  }
  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.nom, g.adresse, g.ville, g.horaires, g.telephone,
              p.id AS prestation_id, p.type, p.duree_min, p.prix_mad
         FROM garage g
         JOIN prestation p ON p.garage_id = g.id
        WHERE g.statut = 'valide'
          AND ($1::text IS NULL OR lower(g.ville) = lower($1))
          AND ($2::text IS NULL OR p.type = $2)
        ORDER BY g.nom, g.id, p.type`,
      [ville || null, prestation || null]
    );
    return res.status(200).json(regrouperParGarage(rows));
  } catch (err) {
    return next(err);
  }
});

// GET /garages/comparer?ids=1,2,3&prestation=vidange : comparaison de 1 à 3 garages (T08.1).
// Pour chaque garage : la prestation demandée et le premier créneau libre (T08.2).
router.get('/comparer', async (req, res, next) => {
  const brut = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
  const ids = [...new Set(brut.map((s) => s.trim()))];
  if (ids.length === 0 || ids.some((s) => !/^[1-9]\d*$/.test(s))) {
    return res.status(400).json({ erreur: 'Indiquez les identifiants des garages, séparés par des virgules.' });
  }
  if (ids.length > COMPARAISON_MAX) {
    return res.status(400).json({ erreur: `Comparez au maximum ${COMPARAISON_MAX} garages.` });
  }
  const prestation = typeof req.query.prestation === 'string' ? req.query.prestation.trim() : '';
  if (!TYPES_PRESTATION.includes(prestation)) {
    return res.status(400).json({ erreur: `Type de prestation inconnu : ${TYPES_PRESTATION.join(', ')}.` });
  }
  const idsNombres = ids.map((s) => Number(s));
  try {
    const { rows } = await pool.query(
      `SELECT g.id, g.nom, g.adresse, g.ville, g.horaires, g.telephone,
              p.id AS prestation_id, p.type, p.duree_min, p.prix_mad
         FROM garage g
         JOIN prestation p ON p.garage_id = g.id
        WHERE g.statut = 'valide' AND g.id = ANY($1::int[]) AND p.type = $2`,
      [idsNombres, prestation]
    );
    const trouves = regrouperParGarage(rows);
    const manquants = idsNombres.filter((id) => !trouves.some((g) => g.id === id));
    if (manquants.length > 0) {
      return res.status(404).json({
        erreur: `Garage introuvable ou ne proposant pas « ${prestation} » : ${manquants.join(', ')}.`,
      });
    }
    const resultat = [];
    for (const id of idsNombres) {
      const { prestations, ...infos } = trouves.find((g) => g.id === id);
      resultat.push({
        ...infos,
        prestation: prestations[0],
        premier_creneau_libre: await premierCreneauLibre(id),
      });
    }
    return res.status(200).json(resultat);
  } catch (err) {
    return next(err);
  }
});

// GET /garages/:id/creneaux?date=AAAA-MM-JJ : créneaux d'un jour pour un garage validé (écran de réservation).
// Route publique : seuls le début et le statut sont renvoyés (« libre », « reserve », « bloque »), jamais le client.
router.get('/:id/creneaux', async (req, res, next) => {
  const id = Number(req.params.id);
  const date = typeof req.query.date === 'string' ? req.query.date : '';
  if (!/^[1-9]\d*$/.test(req.params.id)) {
    return res.status(400).json({ erreur: 'Identifiant de garage invalide.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) {
    return res.status(400).json({ erreur: 'La date doit être au format AAAA-MM-JJ.' });
  }
  try {
    const { rows: garage } = await pool.query(
      "SELECT id FROM garage WHERE id = $1 AND statut = 'valide'",
      [id]
    );
    if (garage.length === 0) {
      return res.status(404).json({ erreur: 'Garage introuvable.' });
    }
    const { rows } = await pool.query(
      `SELECT to_char(debut, 'YYYY-MM-DD"T"HH24:MI') AS debut, statut
         FROM creneau
        WHERE garage_id = $1 AND debut >= $2::date AND debut < $2::date + interval '1 day'
        ORDER BY debut`,
      [id, date]
    );
    return res.status(200).json(rows);
  } catch (err) {
    return next(err);
  }
});

module.exports = { router, garageDuCompte, premierCreneauLibre };
