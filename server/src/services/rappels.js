// Rappels e-mail 24 h avant le rendez-vous (US17).
// Une exécution réclame les rendez-vous confirmés dont le début tombe entre 23 h et 25 h à partir de maintenant,
// puis envoie le rappel. La réclamation est écrite avant l'envoi : deux exécutions ne peuvent pas envoyer deux fois
// le même rappel. Si l'envoi échoue, la réclamation est annulée pour que l'exécution suivante réessaie.
// Les heures de la base sont en UTC, comme dans le reste de l'application (now() AT TIME ZONE 'UTC').
'use strict';

const pool = require('../db');
const { notifierRendezVous } = require('./notifications');

const FENETRE_DEBUT_HEURES = 23;
const FENETRE_FIN_HEURES = 25;
const LIMITE_PAR_EXECUTION = 200;

// Réclame les rendez-vous à rappeler et renvoie leurs identifiants.
// Un rendez-vous annulé ou non confirmé n'est jamais réclamé.
async function reclamerRappelsDus(limite = LIMITE_PAR_EXECUTION) {
  const { rows } = await pool.query(
    `UPDATE rendez_vous SET rappel_envoye_le = (now() AT TIME ZONE 'UTC')
     WHERE id IN (
       SELECT id FROM rendez_vous
       WHERE etat = 'confirme'
         AND rappel_envoye_le IS NULL
         AND debut >= (now() AT TIME ZONE 'UTC') + make_interval(hours => $1)
         AND debut <  (now() AT TIME ZONE 'UTC') + make_interval(hours => $2)
       ORDER BY debut
       LIMIT $3
       FOR UPDATE SKIP LOCKED
     )
     RETURNING id`,
    [FENETRE_DEBUT_HEURES, FENETRE_FIN_HEURES, limite]
  );
  return rows.map((r) => r.id);
}

async function annulerReclamation(rdvId) {
  await pool.query('UPDATE rendez_vous SET rappel_envoye_le = NULL WHERE id = $1', [rdvId]);
}

// Envoie les rappels dus. Ne lève pas d'exception pour un envoi raté : il est compté et réessayé ensuite.
async function envoyerRappelsDus() {
  const ids = await reclamerRappelsDus();
  const bilan = { trouves: ids.length, envoyes: 0, echecs: 0 };
  for (const rdvId of ids) {
    const ok = await notifierRendezVous('rappel', rdvId);
    if (ok) {
      bilan.envoyes += 1;
    } else {
      bilan.echecs += 1;
      await annulerReclamation(rdvId);
    }
  }
  return bilan;
}

module.exports = { envoyerRappelsDus, reclamerRappelsDus, FENETRE_DEBUT_HEURES, FENETRE_FIN_HEURES };
