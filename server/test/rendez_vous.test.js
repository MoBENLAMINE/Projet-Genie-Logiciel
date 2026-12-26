// Tests des rendez-vous (US09 : T09.2, T09.3 ; US10 : T10.1 à T10.3 ; US11 : T11.1 à T11.4 ;
// US12 : T12.1 ; US13 : T13.1 ; US15 : T15.1, T15.2). Le schéma db/schema_garage.sql, db/rendez_vous.sql
// et db/index_planning.sql doivent être appliqués.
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

// Garage validé avec une prestation de 60 minutes (2 créneaux) et une de 30 minutes.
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

async function creneauxDuRdv(rdvId) {
  const { rows } = await pool.query(
    `SELECT to_char(debut, 'YYYY-MM-DD"T"HH24:MI') AS debut, statut FROM creneau
     WHERE rendez_vous_id = $1 ORDER BY debut`,
    [rdvId]
  );
  return rows;
}

// Un client, un garagiste avec son garage, 4 créneaux le 10/01/2027 de 9h à 11h.
async function decor() {
  const client = await creerUtilisateur('c1@test.com', 'client');
  const autre = await creerUtilisateur('c2@test.com', 'client');
  const garagiste = await creerUtilisateur('g1@test.com', 'garage');
  const g = await creerGarage(garagiste, 'Garage Agdal');
  await ouvrirCreneaux(g.garageId, '2027-01-10T09:00', '2027-01-10T11:00');
  return { client, autre, garagiste, ...g };
}

// ---- Réservation (T09.2, T09.3, T10.1, T10.2) ----

test('réserver une prestation de 60 minutes prend deux créneaux consécutifs', async () => {
  const d = await decor();
  const r = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T09:00' });
  assert.equal(r.statut, 201);
  const creneaux = await creneauxDuRdv(r.corps.id);
  assert.deepEqual(creneaux.map((c) => [c.debut, c.statut]), [['2027-01-10T09:00', 'reserve'], ['2027-01-10T09:30', 'reserve']]);
});

test('réserver un créneau déjà pris renvoie 409 avec des suggestions', async () => {
  const d = await decor();
  const premier = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T09:00' });
  assert.equal(premier.statut, 201);
  const second = await appeler('/rendez-vous', 'POST', cookiePour(d.autre, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  assert.equal(second.statut, 409);
  assert.match(second.corps.erreur, /déjà pris/);
  assert.ok(Array.isArray(second.corps.suggestions));
  assert.ok(!second.corps.suggestions.includes('2027-01-10T09:00'));
});

test('une réservation dont un créneau manque est refusée sans rien enregistrer', async () => {
  const d = await decor();
  // 10:30 n'a qu'un créneau restant avant 11:00 : une prestation de 60 minutes ne tient pas.
  const r = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T10:30' });
  assert.equal(r.statut, 409);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM rendez_vous');
  assert.equal(rows[0].n, 0);
  const { rows: res } = await pool.query(`SELECT count(*)::int AS n FROM creneau WHERE statut = 'reserve'`);
  assert.equal(res[0].n, 0);
});

test('une prestation qui n’appartient pas au garage est refusée', async () => {
  const d = await decor();
  const autreGaragiste = await creerUtilisateur('g2@test.com', 'garage');
  const autre = await creerGarage(autreGaragiste, 'Garage Hay Riad');
  const r = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: autre.prestationCourte, debut: '2027-01-10T09:00' });
  assert.equal(r.statut, 400);
});

test('une insertion directe « reserve » sans rendez-vous est refusée par la base (T10.3)', async () => {
  const d = await decor();
  await assert.rejects(
    pool.query(`UPDATE creneau SET statut = 'reserve' WHERE garage_id = $1 AND debut = '2027-01-10T09:00'`, [d.garageId]),
    (err) => err.constraint === 'ck_creneau_rdv'
  );
});

// ---- Annulation et changement (T11.1 à T11.4, T12.1) ----

test('annuler libère les créneaux et ne peut pas se faire deux fois', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T09:00' });
  const annul = await appeler(`/rendez-vous/${rdv.corps.id}/annuler`, 'PATCH', cookiePour(d.client, 'client'));
  assert.equal(annul.statut, 200);
  assert.deepEqual((await creneauxDuRdv(rdv.corps.id)), []);
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM creneau WHERE statut = 'libre'`);
  assert.equal(rows[0].n, 4);
  const deux = await appeler(`/rendez-vous/${rdv.corps.id}/annuler`, 'PATCH', cookiePour(d.client, 'client'));
  assert.equal(deux.statut, 409);
});

test('un autre client ne peut pas annuler le rendez-vous (T11.3)', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/annuler`, 'PATCH', cookiePour(d.autre, 'client'));
  assert.equal(r.statut, 404);
});

test('annuler moins de 2 heures avant est refusé (T11.2)', async () => {
  const d = await decor();
  const proche = new Date(Date.now() + 60 * 60 * 1000);
  proche.setUTCMinutes(proche.getUTCMinutes() < 30 ? 0 : 30, 0, 0);
  const debut = proche.toISOString().slice(0, 16);
  await ouvrirCreneaux(d.garageId, debut, new Date(proche.getTime() + 30 * 60 * 1000).toISOString().slice(0, 16));
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut });
  assert.equal(rdv.statut, 201);
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/annuler`, 'PATCH', cookiePour(d.client, 'client'));
  assert.equal(r.statut, 409);
});

test('GET /rendez-vous/moi liste les rendez-vous du client seulement', async () => {
  const d = await decor();
  await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  const mien = await appeler('/rendez-vous/moi', 'GET', cookiePour(d.client, 'client'));
  assert.equal(mien.statut, 200);
  assert.equal(mien.corps.length, 1);
  assert.equal(mien.corps[0].garage, 'Garage Agdal');
  const autre = await appeler('/rendez-vous/moi', 'GET', cookiePour(d.autre, 'client'));
  assert.equal(autre.corps.length, 0);
});

test('changer de créneau libère l’ancien et réserve le nouveau dans une transaction', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T09:00' });
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/changer`, 'PATCH', cookiePour(d.client, 'client'),
    { debut: '2027-01-10T10:00' });
  assert.equal(r.statut, 200);
  const creneaux = await creneauxDuRdv(rdv.corps.id);
  assert.deepEqual(creneaux.map((c) => c.debut), ['2027-01-10T10:00', '2027-01-10T10:30']);
  const { rows } = await pool.query(`SELECT count(*)::int AS n FROM creneau WHERE statut = 'libre'`);
  assert.equal(rows[0].n, 2);
});

test('changer vers un créneau pris échoue et conserve l’ancienne réservation', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  await appeler('/rendez-vous', 'POST', cookiePour(d.autre, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T10:00' });
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/changer`, 'PATCH', cookiePour(d.client, 'client'),
    { debut: '2027-01-10T10:00' });
  assert.equal(r.statut, 409);
  assert.deepEqual((await creneauxDuRdv(rdv.corps.id)).map((c) => c.debut), ['2027-01-10T09:00']);
});

// ---- Planning et confirmation (T13.1, T15.1, T15.2) ----

test('le planning du garage liste les créneaux de la journée', async () => {
  const d = await decor();
  await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  const r = await appeler('/rendez-vous/planning?date=2027-01-10&vue=jour', 'GET', cookiePour(d.garagiste, 'garage'));
  assert.equal(r.statut, 200);
  assert.equal(r.corps.length, 4);
  assert.equal(r.corps.filter((c) => c.statut === 'reserve').length, 1);
});

test('le garagiste annule un rendez-vous et les créneaux sont libérés (T15.2)', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationLongue, debut: '2027-01-10T09:00' });
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/statut`, 'PATCH', cookiePour(d.garagiste, 'garage'), { etat: 'annule' });
  assert.equal(r.statut, 200);
  assert.deepEqual(await creneauxDuRdv(rdv.corps.id), []);
});

test('un autre garage ne peut pas changer le statut (T15.1)', async () => {
  const d = await decor();
  const rdv = await appeler('/rendez-vous', 'POST', cookiePour(d.client, 'client'),
    { garage_id: d.garageId, prestation_id: d.prestationCourte, debut: '2027-01-10T09:00' });
  const autreGaragiste = await creerUtilisateur('g3@test.com', 'garage');
  await creerGarage(autreGaragiste, 'Garage Maarif');
  const r = await appeler(`/rendez-vous/${rdv.corps.id}/statut`, 'PATCH', cookiePour(autreGaragiste, 'garage'), { etat: 'confirme' });
  assert.equal(r.statut, 404);
});
