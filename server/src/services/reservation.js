// Logique de réservation partagée (US09 : T09.2, T09.3 ; US10 : T10.1, T10.2 ; US12 : T12.1).
// Un rendez-vous occupe des créneaux de 30 minutes consécutifs : durée de la prestation / 30.
// Toute la réservation se fait dans une transaction, et l'UPDATE ne prend que les créneaux « libre ».
'use strict';

const RESERVATION_MIN_HEURES = 2;

class ErreurMetier extends Error {
  constructor(statut, message, extra) {
    super(message);
    this.statut = statut;
    this.extra = extra || {};
  }
}

// Format SQL d'une date naïve en UTC, comparable à creneau.debut (TIMESTAMP).
function nombreDeCreneaux(dureeMin) {
  return Math.ceil(dureeMin / 30);
}

// Prochains créneaux libres d'un garage après maintenant, pour proposer une alternative (T10.2).
async function suggestionsLibres(client, garageId, nombreCreneaux, limite = 3) {
  const { rows } = await client.query(
    `SELECT to_char(c.debut, 'YYYY-MM-DD"T"HH24:MI') AS debut FROM creneau c
     WHERE c.garage_id = $1 AND c.statut = 'libre'
       AND c.debut > (now() AT TIME ZONE 'UTC')
       AND (SELECT count(*) FROM creneau s
            WHERE s.garage_id = c.garage_id AND s.statut = 'libre'
              AND s.debut >= c.debut AND s.debut < c.debut + ($2 * interval '30 minutes')) = $2
     ORDER BY c.debut LIMIT $3`,
    [garageId, nombreCreneaux, limite]
  );
  return rows.map((r) => r.debut);
}

// Réserve les créneaux consécutifs à partir de `debut` pour le rendez-vous `rdvId`.
// Doit être appelée à l'intérieur d'une transaction (BEGIN ... COMMIT) ouverte par l'appelant.
async function reserverCreneaux(client, { rdvId, garageId, dureeMin, debut }) {
  const n = nombreDeCreneaux(dureeMin);
  const fin = `${debut}`;
  // Verrouille les créneaux demandés et compte ceux qui sont libres sur la plage.
  const { rows: libres } = await client.query(
    `SELECT id FROM creneau
     WHERE garage_id = $1 AND statut = 'libre'
       AND debut >= $2::timestamp AND debut < $2::timestamp + ($3 * interval '30 minutes')
     FOR UPDATE`,
    [garageId, fin, n]
  );
  if (libres.length !== n) {
    const suggestions = await suggestionsLibres(client, garageId, n);
    throw new ErreurMetier(409, 'Ce créneau est déjà pris. Voici d’autres créneaux disponibles.', { suggestions });
  }
  // T10.1 : mise à jour conditionnelle, puis contrôle du nombre de lignes modifiées.
  const res = await client.query(
    `UPDATE creneau SET statut = 'reserve', rendez_vous_id = $1
     WHERE garage_id = $2 AND statut = 'libre'
       AND debut >= $3::timestamp AND debut < $3::timestamp + ($4 * interval '30 minutes')`,
    [rdvId, garageId, fin, n]
  );
  if (res.rowCount !== n) {
    throw new ErreurMetier(409, 'Ce créneau est déjà pris. Veuillez réessayer.');
  }
  return n;
}

// Libère les créneaux d'un rendez-vous (T11.1, T15.2).
async function libererCreneaux(client, rdvId) {
  await client.query(
    `UPDATE creneau SET statut = 'libre', rendez_vous_id = NULL WHERE rendez_vous_id = $1`,
    [rdvId]
  );
}

// T11.2 : annulation et changement refusés à moins de 2 heures du premier créneau.
function delaiSuffisant(debutIso) {
  const debut = Date.parse(`${debutIso}:00Z`);
  return debut - Date.now() >= RESERVATION_MIN_HEURES * 3600 * 1000;
}

module.exports = {
  ErreurMetier,
  nombreDeCreneaux,
  reserverCreneaux,
  libererCreneaux,
  suggestionsLibres,
  delaiSuffisant,
  RESERVATION_MIN_HEURES,
};
