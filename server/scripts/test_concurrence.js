// Test de concurrence de la réservation (T10.4, SCRUM-79) : 50 demandes en parallèle sur un même créneau.
// Attendu : exactement 1 réservation (201), les 49 autres refusées (409), et un seul rendez-vous en base.
// Le script TRONQUE les tables : il refuse de tourner si le nom de la base ne contient pas « test ».
// Usage : DATABASE_URL=postgres://.../garage_rabat_test JWT_SECRET=... npm run test:concurrence
'use strict';

const jwt = require('jsonwebtoken');
const pool = require('../src/db');
const app = require('../src/app');

const NB_DEMANDES = 50;
const DEBUT = '2027-01-10T10:00';

// Vrai seulement si le nom de la base (le chemin de l'URL) contient « test ».
function estBaseDeTest(url) {
  try {
    const nom = new URL(url).pathname.replace(/^\//, '');
    return /test/i.test(nom);
  } catch (err) {
    return false;
  }
}

async function principal() {
  const url = process.env.DATABASE_URL;
  if (!url || !estBaseDeTest(url)) {
    throw new Error('DATABASE_URL doit pointer vers une base de test (nom contenant « test »).');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET est requis.');

  await pool.query('TRUNCATE creneau, rendez_vous, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
  const { rows: [garagiste] } = await pool.query(
    `INSERT INTO utilisateur (nom, email, mot_de_passe, role)
     VALUES ('Garage', 'garage@test.com', 'factice', 'garage') RETURNING id`
  );
  const { rows: [garage] } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, 'Garage test', '1 rue Test', 'Rabat', '9h-18h', 'valide') RETURNING id`,
    [garagiste.id]
  );
  const { rows: [prestation] } = await pool.query(
    `INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, 'vidange', 30, 100) RETURNING id`,
    [garage.id]
  );
  await pool.query(`INSERT INTO creneau (garage_id, debut, statut) VALUES ($1, $2, 'libre')`, [garage.id, DEBUT]);

  const jetons = [];
  for (let i = 0; i < NB_DEMANDES; i += 1) {
    const { rows: [client] } = await pool.query(
      `INSERT INTO utilisateur (nom, email, mot_de_passe, role)
       VALUES ($1, $2, 'factice', 'client') RETURNING id`,
      [`Client ${i}`, `client${i}@test.com`]
    );
    jetons.push(jwt.sign({ sub: client.id, role: 'client' }, process.env.JWT_SECRET));
  }

  const serveur = await new Promise((ok) => {
    const s = app.listen(0, () => ok(s));
  });
  const base = `http://127.0.0.1:${serveur.address().port}`;
  try {
    const statuts = await Promise.all(jetons.map((jeton) =>
      fetch(`${base}/rendez-vous`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: `jeton=${jeton}` },
        body: JSON.stringify({ garage_id: garage.id, prestation_id: prestation.id, debut: DEBUT }),
      }).then((r) => r.status)
    ));
    const reussies = statuts.filter((s) => s === 201).length;
    const refusees = statuts.filter((s) => s === 409).length;
    const { rows: [rdv] } = await pool.query(
      `SELECT count(*)::int AS n FROM rendez_vous WHERE garage_id = $1 AND etat <> 'annule'`,
      [garage.id]
    );
    const { rows: [res] } = await pool.query(
      `SELECT count(*)::int AS n FROM creneau WHERE garage_id = $1 AND statut = 'reserve'`,
      [garage.id]
    );
    console.log(`Demandes : ${NB_DEMANDES} | réussies : ${reussies} | refusées : ${refusees}`);
    console.log(`Rendez-vous en base : ${rdv.n} | créneaux réservés : ${res.n}`);
    const ok = reussies === 1 && refusees === NB_DEMANDES - 1 && rdv.n === 1 && res.n === 1;
    if (!ok) throw new Error('Test de concurrence échoué : une seule réservation était attendue.');
    console.log('Test de concurrence réussi.');
  } finally {
    await new Promise((ok) => serveur.close(ok));
    await pool.end();
  }
}

if (require.main === module) {
  principal().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { estBaseDeTest, NB_DEMANDES };
