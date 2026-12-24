// Lectures ajoutées pour le site 2027 : GET /auth/moi, GET /garages/moi, et les détails renvoyés par
// GET /rendez-vous/moi et GET /rendez-vous/planning. Mêmes scripts db/*.sql que rendez_vous.test.js.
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

async function creerUtilisateur(nom, email, role) {
  const { rows } = await pool.query(
    "INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, 'haché-factice', $3) RETURNING id",
    [nom, email, role]
  );
  return rows[0].id;
}

async function appeler(chemin, compte, methode = 'GET', corps) {
  const headers = { 'Content-Type': 'application/json' };
  if (compte) headers.Cookie = `jeton=${jwt.sign({ sub: compte.id, role: compte.role }, process.env.JWT_SECRET, { expiresIn: '2h' })}`;
  const reponse = await fetch(base + chemin, { method: methode, headers, body: corps && JSON.stringify(corps) });
  return { statut: reponse.status, corps: await reponse.json() };
}

// Un client, un garage validé, une vidange de 60 minutes et des créneaux de 9h à 11h le 10/01/2027.
async function decor() {
  const client = { id: await creerUtilisateur('Salma Berrada', 'c@test.com', 'client'), role: 'client' };
  const garagiste = { id: await creerUtilisateur('Karim Bennani', 'g@test.com', 'garage'), role: 'garage' };
  const { rows: g } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, 'Garage Agdal', '12 avenue de France', 'Rabat', '9h-18h', 'valide') RETURNING id`,
    [garagiste.id]
  );
  const { rows: p } = await pool.query(
    "INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, 'vidange', 60, 350) RETURNING id",
    [g[0].id]
  );
  await pool.query(
    `INSERT INTO creneau (garage_id, debut)
     SELECT $1, s FROM generate_series('2027-01-10T09:00'::timestamp, '2027-01-10T10:30'::timestamp, interval '30 minutes') s`,
    [g[0].id]
  );
  return { client, garagiste, garageId: g[0].id, prestationId: p[0].id };
}

test('GET /auth/moi renvoie le compte connecté, sans le mot de passe', async () => {
  const { client } = await decor();
  const r = await appeler('/auth/moi', client);
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { id: client.id, nom: 'Salma Berrada', email: 'c@test.com', role: 'client' });
});

test('GET /auth/moi sans jeton, ou pour un compte supprimé, renvoie 401', async () => {
  assert.equal((await appeler('/auth/moi')).statut, 401);
  assert.equal((await appeler('/auth/moi', { id: 9999, role: 'client' })).statut, 401);
});

test('GET /garages/moi renvoie la fiche du garagiste connecté, et 403 à un client', async () => {
  const { client, garagiste, garageId } = await decor();
  const r = await appeler('/garages/moi', garagiste);
  assert.equal(r.statut, 200);
  assert.equal(r.corps.id, garageId);
  assert.equal(r.corps.statut, 'valide');
  assert.equal((await appeler('/garages/moi', client)).statut, 403);
});

test('GET /garages/moi renvoie 404 tant que le profil n’est pas créé', async () => {
  const id = await creerUtilisateur('Nouveau', 'n@test.com', 'garage');
  assert.equal((await appeler('/garages/moi', { id, role: 'garage' })).statut, 404);
});

test('les rendez-vous du client et le planning donnent l’heure locale et les détails affichés par le site', async () => {
  const { client, garagiste, garageId, prestationId } = await decor();
  const rdv = await appeler('/rendez-vous', client, 'POST', { garage_id: garageId, prestation_id: prestationId, debut: '2027-01-10T09:00' });
  assert.equal(rdv.statut, 201);

  const [mien] = (await appeler('/rendez-vous/moi', client)).corps;
  assert.equal(mien.debut, '2027-01-10T09:00');
  assert.equal(mien.garage_id, garageId);
  assert.equal(mien.adresse, '12 avenue de France');
  assert.equal(mien.duree_min, 60);
  assert.equal(Number(mien.prix_mad), 350);

  const planning = (await appeler('/rendez-vous/planning?date=2027-01-10', garagiste)).corps;
  assert.deepEqual(planning.map((c) => c.debut), ['2027-01-10T09:00', '2027-01-10T09:30', '2027-01-10T10:00', '2027-01-10T10:30']);
  assert.equal(planning[0].client, 'Salma Berrada');
  assert.equal(planning[0].prestation, 'vidange');
  assert.equal(planning[0].etat, 'a_confirmer');
  assert.equal(planning[2].client, null);
});

test('les créneaux proposés après un conflit sont en heure locale, quel que soit le fuseau du serveur', async () => {
  const { client, garageId, prestationId } = await decor();
  const corps = { garage_id: garageId, prestation_id: prestationId, debut: '2027-01-10T09:00' };
  await appeler('/rendez-vous', client, 'POST', corps);
  const r = await appeler('/rendez-vous', client, 'POST', corps);
  assert.equal(r.statut, 409);
  assert.deepEqual(r.corps.suggestions, ['2027-01-10T10:00']);
});
