// Rendez-vous (US09 : T09.2, US10 : T10.1 à T10.2, US11 : T11.1 à T11.4, US12 : T12.1, US13 : T13.1, US15 : T15.1 à T15.2).
// Contrat JSON : voir docs/contrat_api_rendez_vous.md.
'use strict';

const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');
const { garageDuCompte } = require('./garages');
const {
  ErreurMetier, reserverCreneaux, libererCreneaux, delaiSuffisant,
} = require('../services/reservation');
const { notifierRendezVous } = require('../services/notifications');

const router = express.Router();
const FORMAT_DEBUT = /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30)$/;
const ETATS_GARAGE = ['confirme', 'annule', 'termine'];

// Exécute `fn` dans une transaction. Toute erreur annule tout (ROLLBACK).
async function transaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultat = await fn(client);
    await client.query('COMMIT');
    return resultat;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// Gestion commune des erreurs métier : 4xx avec message, sinon transmise à l'erreur générique.
function repondreErreur(res, next, err) {
  if (err instanceof ErreurMetier) {
    return res.status(err.statut).json({ erreur: err.message, ...err.extra });
  }
  return next(err);
}

// POST /rendez-vous (T09.2) : corps { garage_id, prestation_id, debut }.
router.post('/', verifierJeton, exigerRole('client'), async (req, res, next) => {
  const { garage_id: garageId, prestation_id: prestationId, debut } = req.body || {};
  if (!Number.isInteger(garageId) || !Number.isInteger(prestationId) || typeof debut !== 'string' || !FORMAT_DEBUT.test(debut)) {
    return res.status(400).json({ erreur: 'garage_id, prestation_id et debut (AAAA-MM-JJTHH:MM) sont requis.' });
  }
  try {
    const rdv = await transaction(async (client) => {
      // T09.3 : la prestation doit appartenir au garage choisi, validé par l'administrateur.
      const { rows: pr } = await client.query(
        `SELECT p.duree_min FROM prestation p JOIN garage g ON g.id = p.garage_id
         WHERE p.id = $1 AND p.garage_id = $2 AND g.statut = 'valide'`,
        [prestationId, garageId]
      );
      if (pr.length === 0) {
        throw new ErreurMetier(400, 'Cette prestation n’appartient pas à ce garage.');
      }
      const { rows } = await client.query(
        `INSERT INTO rendez_vous (client_id, garage_id, prestation_id, debut)
         VALUES ($1, $2, $3, $4::timestamp) RETURNING id, debut, etat`,
        [req.utilisateur.id, garageId, prestationId, debut]
      );
      await reserverCreneaux(client, { rdvId: rows[0].id, garageId, dureeMin: pr[0].duree_min, debut });
      return rows[0];
    });
    // T16.3 : envoi après le COMMIT. Une panne d'e-mail ne défait pas la réservation.
    await notifierRendezVous('confirmation', rdv.id);
    return res.status(201).json({ id: rdv.id, debut, etat: rdv.etat });
  } catch (err) {
    return repondreErreur(res, next, err);
  }
});

// GET /rendez-vous/moi (T11.4) : liste des rendez-vous du client connecté, les plus proches d'abord.
router.get('/moi', verifierJeton, exigerRole('client'), async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.id, to_char(r.debut, 'YYYY-MM-DD"T"HH24:MI') AS debut, r.etat,
              g.id AS garage_id, g.nom AS garage, g.adresse, g.ville, g.telephone,
              p.type AS prestation, p.duree_min, p.prix_mad
       FROM rendez_vous r
       JOIN garage g ON g.id = r.garage_id
       JOIN prestation p ON p.id = r.prestation_id
       WHERE r.client_id = $1
       ORDER BY r.debut`,
      [req.utilisateur.id]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// PATCH /rendez-vous/:id/annuler (T11.1, T11.2, T11.3) : état et créneaux dans une seule transaction.
router.patch('/:id/annuler', verifierJeton, exigerRole('client'), async (req, res, next) => {
  const id = Number(req.params.id);
  try {
    await transaction(async (client) => {
      // T11.3 : seul le client propriétaire peut annuler.
      const { rows } = await client.query(
        `SELECT id, etat, to_char(debut, 'YYYY-MM-DD"T"HH24:MI') AS debut
         FROM rendez_vous WHERE id = $1 AND client_id = $2 FOR UPDATE`,
        [id, req.utilisateur.id]
      );
      if (rows.length === 0) throw new ErreurMetier(404, 'Rendez-vous introuvable.');
      const rdv = rows[0];
      if (rdv.etat === 'annule' || rdv.etat === 'termine') {
        throw new ErreurMetier(409, 'Ce rendez-vous ne peut plus être annulé.');
      }
      // T11.2 : règle des 2 heures côté serveur.
      if (!delaiSuffisant(rdv.debut)) {
        throw new ErreurMetier(409, "L'annulation n'est plus possible moins de 2 heures avant le rendez-vous.");
      }
      await client.query(`UPDATE rendez_vous SET etat = 'annule' WHERE id = $1`, [id]);
      await libererCreneaux(client, id);
    });
    // T16.3 : envoi après le COMMIT, comme pour la confirmation.
    await notifierRendezVous('annulation', id);
    return res.json({ id, etat: 'annule' });
  } catch (err) {
    return repondreErreur(res, next, err);
  }
});

// PATCH /rendez-vous/:id/changer (T12.1) : corps { debut }. Libération puis réservation dans une transaction.
router.patch('/:id/changer', verifierJeton, exigerRole('client'), async (req, res, next) => {
  const id = Number(req.params.id);
  const { debut } = req.body || {};
  if (typeof debut !== 'string' || !FORMAT_DEBUT.test(debut)) {
    return res.status(400).json({ erreur: 'debut doit être au format AAAA-MM-JJTHH:MM.' });
  }
  try {
    await transaction(async (client) => {
      const { rows } = await client.query(
        `SELECT r.id, r.garage_id, r.etat, p.duree_min,
                to_char(r.debut, 'YYYY-MM-DD"T"HH24:MI') AS debut_actuel
         FROM rendez_vous r JOIN prestation p ON p.id = r.prestation_id
         WHERE r.id = $1 AND r.client_id = $2 FOR UPDATE OF r`,
        [id, req.utilisateur.id]
      );
      if (rows.length === 0) throw new ErreurMetier(404, 'Rendez-vous introuvable.');
      const rdv = rows[0];
      if (rdv.etat === 'annule' || rdv.etat === 'termine') {
        throw new ErreurMetier(409, 'Ce rendez-vous ne peut plus être modifié.');
      }
      if (!delaiSuffisant(rdv.debut_actuel)) {
        throw new ErreurMetier(409, 'Le changement n’est plus possible moins de 2 heures avant le rendez-vous.');
      }
      await libererCreneaux(client, id);
      await client.query(`UPDATE rendez_vous SET debut = $2::timestamp WHERE id = $1`, [id, debut]);
      await reserverCreneaux(client, { rdvId: id, garageId: rdv.garage_id, dureeMin: rdv.duree_min, debut });
    });
    return res.json({ id, debut });
  } catch (err) {
    return repondreErreur(res, next, err);
  }
});

// PATCH /rendez-vous/:id/statut (T15.1, T15.2) : garagiste propriétaire seulement. Corps { etat }.
router.patch('/:id/statut', verifierJeton, exigerRole('garage'), async (req, res, next) => {
  const id = Number(req.params.id);
  const { etat } = req.body || {};
  if (!ETATS_GARAGE.includes(etat)) {
    return res.status(400).json({ erreur: `etat doit valoir : ${ETATS_GARAGE.join(', ')}.` });
  }
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return res.status(409).json({ erreur: "Créez d'abord le profil de votre garage." });
    await transaction(async (client) => {
      const { rows } = await client.query(
        `SELECT id FROM rendez_vous WHERE id = $1 AND garage_id = $2 FOR UPDATE`,
        [id, garageId]
      );
      if (rows.length === 0) throw new ErreurMetier(404, 'Rendez-vous introuvable.');
      await client.query(`UPDATE rendez_vous SET etat = $2 WHERE id = $1`, [id, etat]);
      // T15.2 : une annulation libère les créneaux dans la même transaction.
      if (etat === 'annule') await libererCreneaux(client, id);
    });
    // Le client est prévenu que son rendez-vous est confirmé. Après le COMMIT : un échec d'envoi n'annule rien.
    if (etat === 'confirme') await notifierRendezVous('confirme', id);
    return res.json({ id, etat });
  } catch (err) {
    return repondreErreur(res, next, err);
  }
});

// GET /rendez-vous/planning?date=AAAA-MM-JJ&vue=jour|semaine (T13.1) : planning du garage connecté.
router.get('/planning', verifierJeton, exigerRole('garage'), async (req, res, next) => {
  const { date, vue = 'jour' } = req.query;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !['jour', 'semaine'].includes(vue)) {
    return res.status(400).json({ erreur: 'date (AAAA-MM-JJ) et vue (jour|semaine) sont requis.' });
  }
  const jours = vue === 'semaine' ? 7 : 1;
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return res.status(409).json({ erreur: "Créez d'abord le profil de votre garage." });
    const { rows } = await pool.query(
      `SELECT to_char(c.debut, 'YYYY-MM-DD"T"HH24:MI') AS debut, c.statut, c.rendez_vous_id,
              r.etat, u.nom AS client, p.type AS prestation
       FROM creneau c
       LEFT JOIN rendez_vous r ON r.id = c.rendez_vous_id AND r.garage_id = c.garage_id
       LEFT JOIN utilisateur u ON u.id = r.client_id
       LEFT JOIN prestation p ON p.id = r.prestation_id
       WHERE c.garage_id = $1
         AND c.debut >= $2::date AND c.debut < $2::date + ($3 * interval '1 day')
       ORDER BY c.debut`,
      [garageId, date, jours]
    );
    return res.json(rows);
  } catch (err) {
    return next(err);
  }
});

// GET /rendez-vous/a-confirmer : { n, libres } pour le profil garagiste, sur tous les jours à venir (et pas seulement la semaine).
// n : rendez-vous en attente de confirmation ; libres : créneaux encore libres. Heure de Casablanca.
router.get('/a-confirmer', verifierJeton, exigerRole('garage'), async (req, res, next) => {
  try {
    const garageId = await garageDuCompte(req.utilisateur.id);
    if (!garageId) return res.json({ n: 0, libres: 0 });
    const { rows } = await pool.query(
      `SELECT
         (SELECT COUNT(*)::int FROM rendez_vous r
           WHERE r.garage_id = $1 AND r.etat = 'a_confirmer'
             AND r.debut > (now() AT TIME ZONE 'Africa/Casablanca')) AS n,
         (SELECT COUNT(*)::int FROM creneau c
           WHERE c.garage_id = $1 AND c.statut = 'libre'
             AND c.debut > (now() AT TIME ZONE 'Africa/Casablanca')) AS libres`,
      [garageId]
    );
    return res.json({ n: rows[0].n, libres: rows[0].libres });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
