// Tests du blocage et du déblocage des créneaux par le garage (US14).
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

// Garage validé avec une prestation de 60 minutes et une de 30 minutes.
async function creerGarage(utilisateurId, nom) {
  const { rows } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, $2, '12 rue Oqba', 'Rabat', '9h-18h', 'valide') RETURNING id`,
    [utilisateurId, nom]
  );
  const garageId = rows[0].id;
  const { rows: p } = await pool.query(
    `INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, 'vidange', 60, 300),
                                                                    ($1, 'diagnostic', 30, 150)
     RETURNING id, duree_min`,
    [garageId]
  );
  return { garageId, prestationLongue: p.find((x) => x.duree_min === 60).id, prestationCourte: p.find((x) => x.duree_min === 30).id };
}

// Ouvre des créneaux de 30 minutes entre debut et fin (exclue), comme POST /creneaux/ouvrir.
async function ouvrirCreneaux(garageId, debut, fin) {
  await pool.query(
    `INSERT INTO creneau (garage_id, debut)
     SELECT $1, g FROM generate_series($2::timestamp, $3::timestamp - interval '30 minutes', interval '30 minutes') g`,
    [garageId, debut, fin]
  );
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

async function statuts(garageId) {
  const { rows } = await pool.query(
    `SELECT to_char(debut, 'YYYY-MM-DD"T"HH24:MI') AS debut, statut FROM creneau
      WHERE garage_id = $1 ORDER BY debut`,
    [garageId]
  );
  return rows.map((c) => [c.debut, c.statut]);
}

// Un client, un garagiste avec son garage, 4 créneaux le 10/01/2027 de 9h à 11h.
async function decor() {
  const client = await creerUtilisateur('c1@test.com', 'client');
  const garagiste = await creerUtilisateur('g1@test.com', 'garage');
  const g = await creerGarage(garagiste, 'Garage Agdal');
  await ouvrirCreneaux(g.garageId, '2027-01-10T09:00', '2027-01-10T11:00');
  return { client, garagiste, ...g };
}

// ---- Blocage (US14) ----

test('bloquer une plage libre passe ses créneaux à « bloque »', async () => {
  const d = await decor();
  const r = await appeler('/creneaux/bloquer', 'POST', cookiePour(d.garagiste, 'garage'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T10:00' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { bloques: 2 });
  assert.deepEqual(await statuts(d.garageId), [
    ['2027-01-10T09:00', 'bloque'], ['2027-01-10T09:30', 'bloque'],
    ['2027-01-10T10:00', 'libre'], ['2027-01-10T10:30', 'libre'],
  ]);
});

test('un créneau bloqué n\'est pas réservable : la réservation renvoie 409', async () => {
  const d = await decor();
  await appeler('/creneaux/bloquer', 'POST', cookiePour(d.garagiste, 'garage'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T09:30' });
  const r = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  assert.equal(r.statut, 409);
  assert.deepEqual(r.corps.suggestions, ['2027-01-10T09:30', '2027-01-10T10:00', '2027-01-10T10:30']);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM rendez_vous WHERE garage_id = $1", [d.garageId]);
  assert.equal(rows[0].n, 0);
});

test('une plage qui contient un rendez-vous est refusée entièrement (409), rien n\'est modifié', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T10:00' });
  assert.equal(rdv.statut, 201);
  const avant = await statuts(d.garageId);
  const r = await appeler('/creneaux/bloquer', 'POST', cookiePour(d.garagiste, 'garage'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T11:00' });
  assert.equal(r.statut, 409);
  assert.deepEqual(r.corps.occupes, ['2027-01-10T10:00', '2027-01-10T10:30']);
  assert.deepEqual(await statuts(d.garageId), avant);
});

test('bloquer une plage déjà bloquée ne change rien et ne renvoie pas d\'erreur', async () => {
  const d = await decor();
  const cookie = cookiePour(d.garagiste, 'garage');
  await appeler('/creneaux/bloquer', 'POST', cookie, { debut: '2027-01-10T09:00', fin: '2027-01-10T10:00' });
  const r = await appeler('/creneaux/bloquer', 'POST', cookie, { debut: '2027-01-10T09:00', fin: '2027-01-10T10:00' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { bloques: 0 });
});

test('un autre garage ne peut pas bloquer les créneaux de ce garage', async () => {
  const d = await decor();
  const autre = await creerUtilisateur('g2@test.com', 'garage');
  await creerGarage(autre, 'Garage Hay Riad');
  const r = await appeler('/creneaux/bloquer', 'POST', cookiePour(autre, 'garage'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T11:00' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { bloques: 0 });
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM creneau WHERE garage_id = $1 AND statut = 'libre'", [d.garageId]);
  assert.equal(rows[0].n, 4);
});

test('un client ne peut pas bloquer de créneaux (403)', async () => {
  const d = await decor();
  const r = await appeler('/creneaux/bloquer', 'POST', cookiePour(d.client, 'client'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T11:00' });
  assert.equal(r.statut, 403);
});

test('une plage mal formée est refusée (400)', async () => {
  const d = await decor();
  const r = await appeler('/creneaux/bloquer', 'POST', cookiePour(d.garagiste, 'garage'),
    { debut: '2027-01-10T09:15', fin: '2027-01-10T10:00' });
  assert.equal(r.statut, 400);
  assert.equal((await statuts(d.garageId)).every(([, s]) => s === 'libre'), true);
});

// ---- Déblocage (US14) ----

test('débloquer rend réservables les créneaux bloqués', async () => {
  const d = await decor();
  const cookie = cookiePour(d.garagiste, 'garage');
  await appeler('/creneaux/bloquer', 'POST', cookie, { debut: '2027-01-10T09:00', fin: '2027-01-10T10:00' });
  const r = await appeler('/creneaux/debloquer', 'POST', cookie, { debut: '2027-01-10T09:00', fin: '2027-01-10T10:00' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { debloques: 2 });
  assert.equal((await statuts(d.garageId)).every(([, s]) => s === 'libre'), true);
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  assert.equal(rdv.statut, 201);
});

test('débloquer ne touche pas aux rendez-vous ni aux créneaux libres', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  assert.equal(rdv.statut, 201);
  const r = await appeler('/creneaux/debloquer', 'POST', cookiePour(d.garagiste, 'garage'),
    { debut: '2027-01-10T09:00', fin: '2027-01-10T11:00' });
  assert.deepEqual(r.corps, { debloques: 0 });
  assert.deepEqual(await statuts(d.garageId), [
    ['2027-01-10T09:00', 'reserve'], ['2027-01-10T09:30', 'libre'],
    ['2027-01-10T10:00', 'libre'], ['2027-01-10T10:30', 'libre'],
  ]);
});
