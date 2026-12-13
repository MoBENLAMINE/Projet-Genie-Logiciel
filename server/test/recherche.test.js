// Tests de la recherche et de la comparaison de garages (US07 : T07.1, T07.2, T07.3 ; US08 : T08.1, T08.2).
// Lancer avec : DATABASE_URL=... JWT_SECRET=... npm test (db/schema_garage.sql doit être appliqué).
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../src/db');
const app = require('../src/app');

const RACINE_DB = path.join(__dirname, '..', '..', 'db');

let serveur;
let base;

before(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  await pool.query(fs.readFileSync(path.join(RACINE_DB, 'index_recherche.sql'), 'utf8'));
  await new Promise((ok) => {
    serveur = app.listen(0, () => {
      base = `http://127.0.0.1:${serveur.address().port}`;
      ok();
    });
  });
});

after(async () => {
  await new Promise((ok) => serveur.close(ok));
  await pool.end();
});

beforeEach(async () => {
  await pool.query('TRUNCATE creneau, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function creerGarage({ nom, ville, statut = 'valide', prestations = [] }) {
  const { rows: u } = await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4) RETURNING id',
    [nom, `${nom.replace(/\s/g, '').toLowerCase()}@example.test`, 'haché-factice', 'garage']
  );
  const { rows: g } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, $2, '1 rue du Test', $3, '9h-18h', $4) RETURNING id`,
    [u[0].id, nom, ville, statut]
  );
  for (const p of prestations) {
    await pool.query(
      'INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, $2, 30, 150)',
      [g[0].id, p]
    );
  }
  return g[0].id;
}

async function ajouterCreneau(garageId, debut, statut = 'libre') {
  const rdv = statut === 'reserve' ? 1 : null;
  await pool.query(
    'INSERT INTO creneau (garage_id, debut, statut, rendez_vous_id) VALUES ($1, $2, $3, $4)',
    [garageId, debut, statut, rdv]
  );
}

async function lire(chemin) {
  const reponse = await fetch(base + chemin);
  const texte = await reponse.text();
  return { statut: reponse.status, corps: texte ? JSON.parse(texte) : null };
}

// ---- Recherche (T07.1) ----

test('la recherche ne renvoie que les garages validés de la ville demandée', async () => {
  await creerGarage({ nom: 'Garage Agdal', ville: 'Rabat', prestations: ['vidange'] });
  await creerGarage({ nom: 'Garage Hay', ville: 'Rabat', prestations: ['vidange'] });
  await creerGarage({ nom: 'Garage Caché', ville: 'Rabat', statut: 'en_attente', prestations: ['vidange'] });
  await creerGarage({ nom: 'Garage Salé', ville: 'Salé', prestations: ['vidange'] });

  const { statut, corps } = await lire('/garages?ville=rabat');
  assert.equal(statut, 200);
  assert.deepEqual(corps.map((g) => g.nom).sort(), ['Garage Agdal', 'Garage Hay']);
});

test('une ville sans garage donne une liste vide', async () => {
  await creerGarage({ nom: 'Garage Agdal', ville: 'Rabat', prestations: ['vidange'] });
  const { statut, corps } = await lire('/garages?ville=Marrakech');
  assert.equal(statut, 200);
  assert.deepEqual(corps, []);
});

test('la recherche filtre sur le type de prestation et regroupe les prestations par garage', async () => {
  await creerGarage({ nom: 'Garage Mixte', ville: 'Rabat', prestations: ['vidange', 'freins'] });
  await creerGarage({ nom: 'Garage Freins', ville: 'Rabat', prestations: ['freins'] });

  const { corps } = await lire('/garages?ville=Rabat&prestation=vidange');
  assert.equal(corps.length, 1);
  assert.equal(corps[0].nom, 'Garage Mixte');
  assert.deepEqual(corps[0].prestations.map((p) => p.type), ['vidange']);

  const sansFiltre = await lire('/garages?ville=Rabat');
  const mixte = sansFiltre.corps.find((g) => g.nom === 'Garage Mixte');
  assert.deepEqual(mixte.prestations.map((p) => p.type).sort(), ['freins', 'vidange']);
});

test('la recherche refuse un type de prestation inconnu et une ville trop longue', async () => {
  assert.equal((await lire('/garages?prestation=carrosserie')).statut, 400);
  assert.equal((await lire(`/garages?ville=${'a'.repeat(101)}`)).statut, 400);
});

test('une injection SQL dans la ville ne modifie rien et ne renvoie aucun garage', async () => {
  await creerGarage({ nom: 'Garage Agdal', ville: 'Rabat', prestations: ['vidange'] });
  const { statut, corps } = await lire("/garages?ville=' OR '1'='1");
  assert.equal(statut, 200);
  assert.deepEqual(corps, []);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM garage');
  assert.equal(rows[0].n, 1);
});

// ---- Comparaison (T08.1) et premier créneau libre (T08.2) ----

test('la comparaison accepte 3 garages et refuse 4', async () => {
  const ids = [];
  for (const nom of ['A', 'B', 'C', 'D']) {
    ids.push(await creerGarage({ nom: `Garage ${nom}`, ville: 'Rabat', prestations: ['revision'] }));
  }
  const trois = await lire(`/garages/comparer?ids=${ids.slice(0, 3).join(',')}&prestation=revision`);
  assert.equal(trois.statut, 200);
  assert.equal(trois.corps.length, 3);

  const quatre = await lire(`/garages/comparer?ids=${ids.join(',')}&prestation=revision`);
  assert.equal(quatre.statut, 400);
});

test('la comparaison refuse les identifiants invalides et la prestation absente', async () => {
  const id = await creerGarage({ nom: 'Garage A', ville: 'Rabat', prestations: ['revision'] });
  assert.equal((await lire(`/garages/comparer?ids=abc&prestation=revision`)).statut, 400);
  assert.equal((await lire(`/garages/comparer?ids=${id}`)).statut, 400);
  assert.equal((await lire(`/garages/comparer?ids=&prestation=revision`)).statut, 400);
});

test('la comparaison renvoie 404 si un garage ne propose pas la prestation', async () => {
  const a = await creerGarage({ nom: 'Garage A', ville: 'Rabat', prestations: ['revision'] });
  const b = await creerGarage({ nom: 'Garage B', ville: 'Rabat', prestations: ['freins'] });
  const { statut } = await lire(`/garages/comparer?ids=${a},${b}&prestation=revision`);
  assert.equal(statut, 404);
});

test('le premier créneau libre futur est le plus proche, sans les créneaux réservés ni passés', async () => {
  const id = await creerGarage({ nom: 'Garage A', ville: 'Rabat', prestations: ['vidange'] });
  await ajouterCreneau(id, '2020-01-01T09:00');
  await ajouterCreneau(id, '2099-06-10T09:00', 'reserve');
  await ajouterCreneau(id, '2099-06-10T10:30');
  await ajouterCreneau(id, '2099-06-10T09:30');

  const { corps } = await lire(`/garages/comparer?ids=${id}&prestation=vidange`);
  assert.equal(corps[0].premier_creneau_libre, '2099-06-10T09:30');
});

test('sans créneau libre futur, premier_creneau_libre vaut null', async () => {
  const id = await creerGarage({ nom: 'Garage A', ville: 'Rabat', prestations: ['vidange'] });
  const { corps } = await lire(`/garages/comparer?ids=${id}&prestation=vidange`);
  assert.equal(corps[0].premier_creneau_libre, null);
});

// ---- Données de test (T07.3) ----

test('le script de données de test crée 500 garages validés, chacun avec une prestation', async () => {
  const seed = fs.readFileSync(path.join(RACINE_DB, 'seed_garages_test.sql'), 'utf8');
  await pool.query(seed);
  await pool.query(seed); // relançable : pas de doublon
  const { rows } = await pool.query(
    `SELECT count(*)::int AS garages,
            count(*) FILTER (WHERE g.statut = 'valide')::int AS valides,
            count(DISTINCT p.garage_id)::int AS avec_prestation
       FROM garage g LEFT JOIN prestation p ON p.garage_id = g.id`
  );
  assert.deepEqual(rows[0], { garages: 500, valides: 500, avec_prestation: 500 });
});

test('les index de recherche existent après application de db/index_recherche.sql', async () => {
  const { rows } = await pool.query(
    "SELECT indexname FROM pg_indexes WHERE indexname IN ('ix_garage_ville', 'ix_prestation_type')"
  );
  assert.deepEqual(rows.map((r) => r.indexname).sort(), ['ix_garage_ville', 'ix_prestation_type']);
});
