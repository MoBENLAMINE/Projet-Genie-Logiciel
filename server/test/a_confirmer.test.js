// Tests de GET /rendez-vous/a-confirmer : compteur « à confirmer » du garagiste (tous les rendez-vous à venir).
// Le schéma db/schema_garage.sql, db/rendez_vous.sql et db/index_planning.sql doivent être appliqués.
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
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

async function creerUtilisateur(email, role) {
  const { rows } = await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test', email, 'haché-factice', role]
  );
  return rows[0].id;
}

async function creerGarage(utilisateurId, nom) {
  const { rows } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, $2, '12 rue Oqba', 'Rabat', '9h-18h', 'valide') RETURNING id`,
    [utilisateurId, nom]
  );
  const { rows: p } = await pool.query(
    `INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, 'vidange', 60, 300) RETURNING id`,
    [rows[0].id]
  );
  return { garageId: rows[0].id, prestationId: p[0].id };
}

// Ajoute un rendez-vous à `decalageJours` jours de aujourd'hui (négatif = passé), à 10 h, dans l'état donné.
async function ajouterRendezVous({ clientId, garageId, prestationId, decalageJours, etat }) {
  await pool.query(
    `INSERT INTO rendez_vous (client_id, garage_id, prestation_id, debut, etat)
     VALUES ($1, $2, $3, (CURRENT_DATE + $4::int) + time '10:00', $5)`,
    [clientId, garageId, prestationId, decalageJours, etat]
  );
}

async function ajouterCreneau(garageId, decalageJours, statut, heure = '09:00') {
  await pool.query(
    `INSERT INTO creneau (garage_id, debut, statut) VALUES ($1, (CURRENT_DATE + $2::int) + $4::time, $3)`,
    [garageId, decalageJours, statut, heure]
  );
}

function cookiePour(id, role) {
  return `jeton=${jwt.sign({ sub: id, role }, process.env.JWT_SECRET, { expiresIn: '2h' })}`;
}

async function lire(cookie) {
  const reponse = await fetch(base + '/rendez-vous/a-confirmer', { headers: cookie ? { Cookie: cookie } : {} });
  return { statut: reponse.status, corps: await reponse.json().catch(() => null) };
}

test('sans jeton, la route refuse (401)', async () => {
  const r = await lire(null);
  assert.equal(r.statut, 401);
});

test('un client ne peut pas lire le compteur d un garage (403)', async () => {
  const clientId = await creerUtilisateur('client@test.com', 'client');
  const r = await lire(cookiePour(clientId, 'client'));
  assert.equal(r.statut, 403);
});

test('compte les rendez-vous à venir en attente, y compris ceux de la semaine suivante', async () => {
  const clientId = await creerUtilisateur('client@test.com', 'client');
  const garagiste = await creerUtilisateur('garage@test.com', 'garage');
  const { garageId, prestationId } = await creerGarage(garagiste, 'Garage Atlas');
  await ajouterRendezVous({ clientId, garageId, prestationId, decalageJours: 1, etat: 'a_confirmer' });
  await ajouterRendezVous({ clientId, garageId, prestationId, decalageJours: 7, etat: 'a_confirmer' });
  const r = await lire(cookiePour(garagiste, 'garage'));
  assert.equal(r.statut, 200);
  assert.equal(r.corps.n, 2);
});

test('ne compte pas un rendez-vous passé, ni un rendez-vous déjà confirmé', async () => {
  const clientId = await creerUtilisateur('client@test.com', 'client');
  const garagiste = await creerUtilisateur('garage@test.com', 'garage');
  const { garageId, prestationId } = await creerGarage(garagiste, 'Garage Atlas');
  await ajouterRendezVous({ clientId, garageId, prestationId, decalageJours: -3, etat: 'a_confirmer' });
  await ajouterRendezVous({ clientId, garageId, prestationId, decalageJours: 2, etat: 'confirme' });
  const r = await lire(cookiePour(garagiste, 'garage'));
  assert.equal(r.corps.n, 0);
});

test('ne compte que les rendez-vous du garage connecté', async () => {
  const clientId = await creerUtilisateur('client@test.com', 'client');
  const garagisteA = await creerUtilisateur('a@test.com', 'garage');
  const garagisteB = await creerUtilisateur('b@test.com', 'garage');
  const garageA = await creerGarage(garagisteA, 'Garage A');
  const garageB = await creerGarage(garagisteB, 'Garage B');
  await ajouterRendezVous({ clientId, garageId: garageB.garageId, prestationId: garageB.prestationId, decalageJours: 3, etat: 'a_confirmer' });
  const r = await lire(cookiePour(garagisteA, 'garage'));
  assert.equal(r.corps.n, 0);
  await ajouterRendezVous({ clientId, garageId: garageA.garageId, prestationId: garageA.prestationId, decalageJours: 3, etat: 'a_confirmer' });
  const r2 = await lire(cookiePour(garagisteA, 'garage'));
  assert.equal(r2.corps.n, 1);
});

test('compte les créneaux libres à venir, toutes semaines confondues (pas seulement la semaine affichée)', async () => {
  const garagiste = await creerUtilisateur('garage@test.com', 'garage');
  const { garageId } = await creerGarage(garagiste, 'Garage Atlas');
  await ajouterCreneau(garageId, 5, 'libre');
  await ajouterCreneau(garageId, 9, 'libre');
  await ajouterCreneau(garageId, 9, 'bloque', '10:00');
  await ajouterCreneau(garageId, -2, 'libre');
  const r = await lire(cookiePour(garagiste, 'garage'));
  assert.equal(r.corps.libres, 2);
});

test('le garage confirme un rendez-vous : le statut change et la route répond 200', async () => {
  const clientId = await creerUtilisateur('client@test.com', 'client');
  const garagiste = await creerUtilisateur('garage@test.com', 'garage');
  const { garageId, prestationId } = await creerGarage(garagiste, 'Garage Atlas');
  await ajouterRendezVous({ clientId, garageId, prestationId, decalageJours: 4, etat: 'a_confirmer' });
  const { rows } = await pool.query('SELECT id FROM rendez_vous');
  const reponse = await fetch(`${base}/rendez-vous/${rows[0].id}/statut`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Cookie: cookiePour(garagiste, 'garage') },
    body: JSON.stringify({ etat: 'confirme' }),
  });
  assert.equal(reponse.status, 200);
  const { rows: etat } = await pool.query('SELECT etat FROM rendez_vous WHERE id = $1', [rows[0].id]);
  assert.equal(etat[0].etat, 'confirme');
  const r = await lire(cookiePour(garagiste, 'garage'));
  assert.deepEqual(r.corps, { n: 0, libres: 0 });
});
