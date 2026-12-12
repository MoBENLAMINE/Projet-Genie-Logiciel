// Tests des disponibilités du garage (US05 : T05.1, T05.2, T05.3).
// Lancer avec : DATABASE_URL=... JWT_SECRET=... npm test (le schéma db/schema_garage.sql doit être appliqué).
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
  await pool.query('TRUNCATE creneau, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function creerUtilisateur(email, role) {
  const { rows } = await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test', email, 'haché-factice', role]
  );
  return rows[0].id;
}

async function creerGarage(utilisateurId) {
  const { rows } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires)
     VALUES ($1, 'Garage Agdal', '12 rue Oqba', 'Rabat', '9h-18h') RETURNING id`,
    [utilisateurId]
  );
  return rows[0].id;
}

function cookiePour(id, role) {
  return `jeton=${jwt.sign({ sub: id, role }, process.env.JWT_SECRET, { expiresIn: '2h' })}`;
}

async function appeler(chemin, methode, cookie, corps) {
  const reponse = await fetch(base + chemin, {
    method: methode,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await reponse.text();
  return { statut: reponse.status, corps: texte ? JSON.parse(texte) : null };
}

async function compterCreneaux() {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM creneau');
  return rows[0].n;
}

// ---- Ouverture des disponibilités (T05.2) ----

test('ouvrir une heure crée deux créneaux de 30 minutes', async () => {
  const uid = await creerUtilisateur('g1@test.com', 'garage');
  await creerGarage(uid);
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'garage'),
    { debut: '2026-12-14T09:00', fin: '2026-12-14T10:00' });
  assert.equal(r.statut, 201);
  assert.deepEqual(r.corps, { ajoutes: 2 });
  const { rows } = await pool.query('SELECT debut, statut FROM creneau ORDER BY debut');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].statut, 'libre');
  assert.equal(new Date(rows[1].debut).toISOString().slice(11, 16), '09:30');
});

test('rouvrir la même plage ne crée aucun doublon', async () => {
  const uid = await creerUtilisateur('g2@test.com', 'garage');
  await creerGarage(uid);
  const cookie = cookiePour(uid, 'garage');
  await appeler('/creneaux/ouvrir', 'POST', cookie, { debut: '2026-12-14T09:00', fin: '2026-12-14T10:00' });
  const r = await appeler('/creneaux/ouvrir', 'POST', cookie, { debut: '2026-12-14T09:00', fin: '2026-12-14T11:00' });
  assert.equal(r.statut, 201);
  assert.deepEqual(r.corps, { ajoutes: 2 });
  assert.equal(await compterCreneaux(), 4);
});

test('une fin qui n\'est pas après le début est refusée (400)', async () => {
  const uid = await creerUtilisateur('g3@test.com', 'garage');
  await creerGarage(uid);
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'garage'),
    { debut: '2026-12-14T10:00', fin: '2026-12-14T10:00' });
  assert.equal(r.statut, 400);
  assert.equal(await compterCreneaux(), 0);
});

test('une heure non alignée sur 30 minutes est refusée (400)', async () => {
  const uid = await creerUtilisateur('g4@test.com', 'garage');
  await creerGarage(uid);
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'garage'),
    { debut: '2026-12-14T09:15', fin: '2026-12-14T10:00' });
  assert.equal(r.statut, 400);
  assert.equal(await compterCreneaux(), 0);
});

test('une plage de plus de 31 jours est refusée (400)', async () => {
  const uid = await creerUtilisateur('g5@test.com', 'garage');
  await creerGarage(uid);
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'garage'),
    { debut: '2026-12-01T09:00', fin: '2027-01-15T09:00' });
  assert.equal(r.statut, 400);
});

test('un client ne peut pas ouvrir de disponibilités (403)', async () => {
  const uid = await creerUtilisateur('c1@test.com', 'client');
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'client'),
    { debut: '2026-12-14T09:00', fin: '2026-12-14T10:00' });
  assert.equal(r.statut, 403);
});

test('un garage sans profil reçoit 409, rien n\'est créé', async () => {
  const uid = await creerUtilisateur('g6@test.com', 'garage');
  const r = await appeler('/creneaux/ouvrir', 'POST', cookiePour(uid, 'garage'),
    { debut: '2026-12-14T09:00', fin: '2026-12-14T10:00' });
  assert.equal(r.statut, 409);
  assert.equal(await compterCreneaux(), 0);
});

// ---- Schéma (T05.1 et T05.3) ----

test('un créneau réservé doit avoir un rendez-vous (contrainte ck_creneau_rdv)', async () => {
  const uid = await creerUtilisateur('g7@test.com', 'garage');
  const garageId = await creerGarage(uid);
  await assert.rejects(
    pool.query("INSERT INTO creneau (garage_id, debut, statut) VALUES ($1, '2026-12-14 09:00', 'reserve')", [garageId]),
    /ck_creneau_rdv/
  );
});

test('deux créneaux au même début pour un garage sont refusés (unicité)', async () => {
  const uid = await creerUtilisateur('g8@test.com', 'garage');
  const garageId = await creerGarage(uid);
  await pool.query("INSERT INTO creneau (garage_id, debut) VALUES ($1, '2026-12-14 09:00')", [garageId]);
  await assert.rejects(
    pool.query("INSERT INTO creneau (garage_id, debut) VALUES ($1, '2026-12-14 09:00')", [garageId]),
    /uq_creneau_garage_debut/
  );
});

test("l'index partiel ix_creneau_libre existe", async () => {
  const { rows } = await pool.query("SELECT 1 FROM pg_indexes WHERE indexname = 'ix_creneau_libre'");
  assert.equal(rows.length, 1);
});

// Critère d'acceptation de T05.2 : six jours de 9 h à 18 h donnent 108 créneaux, et relancer la même période n'en ajoute aucun.
test('six jours de 9 h à 18 h donnent 108 créneaux, relancés sans doublon', async () => {
  const uid = await creerUtilisateur('g9@test.com', 'garage');
  await creerGarage(uid);
  const cookie = cookiePour(uid, 'garage');
  const jours = ['14', '15', '16', '17', '18', '19'];
  let total = 0;
  for (const j of jours) {
    const r = await appeler('/creneaux/ouvrir', 'POST', cookie, { debut: `2026-12-${j}T09:00`, fin: `2026-12-${j}T18:00` });
    assert.equal(r.statut, 201);
    total += r.corps.ajoutes;
  }
  assert.equal(total, 108);
  assert.equal(await compterCreneaux(), 108);
  for (const j of jours) {
    const r = await appeler('/creneaux/ouvrir', 'POST', cookie, { debut: `2026-12-${j}T09:00`, fin: `2026-12-${j}T18:00` });
    assert.deepEqual(r.corps, { ajoutes: 0 });
  }
  assert.equal(await compterCreneaux(), 108);
});
