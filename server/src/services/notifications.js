// Envoi des e-mails de rendez-vous, après le COMMIT (US16 : T16.3).
// Une panne d'envoi ne remet jamais en cause la réservation : l'erreur est attrapée et journalisée.
'use strict';

const pool = require('../db');
const { envoyer } = require('./courriel');
const { gabaritConfirmation, gabaritAnnulation, gabaritRendezVousConfirme, gabaritRappel } = require('./gabarits');

const GABARITS = {
  confirmation: gabaritConfirmation,
  annulation: gabaritAnnulation,
  confirme: gabaritRendezVousConfirme,
  rappel: gabaritRappel,
};

// Journal des envois : une ligne JSON par tentative, réussie ou non.
function journaliser(niveau, entree) {
  const ligne = JSON.stringify({ horodatage: new Date().toISOString(), ...entree });
  if (niveau === 'erreur') console.error(ligne);
  else console.log(ligne);
}

async function chargerDetails(rdvId) {
  const { rows } = await pool.query(
    `SELECT u.email, u.nom AS nom_client, g.nom AS garage, p.type AS prestation,
            to_char(r.debut, 'YYYY-MM-DD"T"HH24:MI') AS debut
     FROM rendez_vous r
     JOIN utilisateur u ON u.id = r.client_id
     JOIN garage g ON g.id = r.garage_id
     JOIN prestation p ON p.id = r.prestation_id
     WHERE r.id = $1`,
    [rdvId]
  );
  return rows[0];
}

// À appeler après le COMMIT de la transaction. Ne lève jamais d'exception.
async function notifierRendezVous(type, rdvId) {
  try {
    const details = await chargerDetails(rdvId);
    if (!details) {
      journaliser('erreur', { type, rdvId, statut: 'ignore', raison: 'rendez-vous introuvable' });
      return false;
    }
    const { sujet, texte } = GABARITS[type]({
      nomClient: details.nom_client,
      nomGarage: details.garage,
      prestation: details.prestation,
      debut: details.debut,
    });
    const debutEnvoi = Date.now();
    await envoyer({ a: details.email, sujet, texte });
    // T16.4 : délai entre le lancement de l'envoi et la remise au transport SMTP.
    journaliser('info', { type, rdvId, statut: 'envoye', duree_ms: mesurerDelai(debutEnvoi) });
    return true;
  } catch (err) {
    journaliser('erreur', { type, rdvId, statut: 'echec', erreur: err.message });
    return false;
  }
}

// T16.4 : délai écoulé depuis `debutMs` (horloge Date.now()), en millisecondes entières.
function mesurerDelai(debutMs, maintenantMs = Date.now()) {
  return Math.max(0, Math.round(maintenantMs - debutMs));
}

module.exports = { notifierRendezVous, journaliser, mesurerDelai };
