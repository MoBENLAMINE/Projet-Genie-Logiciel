// Tests de la lecture publique des créneaux d'un jour (écran de réservation, GET /garages/:id/creneaux).
// Lancer avec : DATABASE_URL=... JWT_SECRET=... npm test (db/schema_garage.sql doit être appliqué).
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/db');
const app = require('../src/app');

let serveur;
let base;

before(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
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
  await pool.query('TRUNCATE creneau, rendez_vous, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function creerGarage(email, statut) {
  const { rows: u } = await pool.query(
    "INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ('Garage', $1, 'haché-factice', 'garage') RETURNING id",
    [email]
  );
  const { rows: g } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, 'Garage Test', 'Agdal', 'Rabat', '8h30-18h30', $2) RETURNING id`,
    [u[0].id, statut]
  );
  return g[0].id;
}

async function lire(chemin) {
  const reponse = await fetch(base + chemin);
  return { statut: reponse.status, corps: await reponse.json() };
}

test('les créneaux du jour sont renvoyés triés, avec leur statut, sans donnée client', async () => {
  const garageId = await creerGarage('g1@test.local', 'valide');
  await pool.query(
    `INSERT INTO creneau (garage_id, debut, statut) VALUES
       ($1, '2027-01-10 10:30', 'libre'), ($1, '2027-01-10 09:00', 'bloque'),
       ($1, '2027-01-11 09:00', 'libre')`,
    [garageId]
  );
  const { statut, corps } = await lire(`/garages/${garageId}/creneaux?date=2027-01-10`);
  assert.equal(statut, 200);
  assert.deepEqual(corps, [
    { debut: '2027-01-10T09:00', statut: 'bloque' },
    { debut: '2027-01-10T10:30', statut: 'libre' },
  ]);
});

test('un jour sans créneau renvoie une liste vide', async () => {
  const garageId = await creerGarage('g2@test.local', 'valide');
  const { statut, corps } = await lire(`/garages/${garageId}/creneaux?date=2027-01-10`);
  assert.equal(statut, 200);
  assert.deepEqual(corps, []);
});

test('un garage non validé est introuvable', async () => {
  const garageId = await creerGarage('g3@test.local', 'en_attente');
  const { statut } = await lire(`/garages/${garageId}/creneaux?date=2027-01-10`);
  assert.equal(statut, 404);
});

test('une date ou un identifiant mal formé renvoie 400', async () => {
  const garageId = await creerGarage('g4@test.local', 'valide');
  assert.equal((await lire(`/garages/${garageId}/creneaux?date=10-01-2027`)).statut, 400);
  assert.equal((await lire(`/garages/${garageId}/creneaux`)).statut, 400);
  assert.equal((await lire('/garages/abc/creneaux?date=2027-01-10')).statut, 400);
});
