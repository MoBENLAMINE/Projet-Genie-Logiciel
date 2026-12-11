// Tests de la partie garagiste : profil (T03.5) et prestations (T04.6).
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
  await pool.query('TRUNCATE prestation, creneau, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function creerUtilisateur(email, role) {
  const { rows } = await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test', email, 'haché-factice', role]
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

const PROFIL_VALIDE = { nom: 'Garage Agdal', adresse: '12 rue Oqba', ville: 'Rabat', horaires: '9h-18h' };

// ---- Profil du garage (T03.2, T03.3, T03.5) ----

test('un profil sans horaires est refusé (400)', async () => {
  const id = await creerUtilisateur('g1@test.com', 'garage');
  const r = await appeler('/garages/moi', 'PUT', cookiePour(id, 'garage'), { ...PROFIL_VALIDE, horaires: '' });
  assert.equal(r.statut, 400);
});

test('la première sauvegarde crée le garage en attente', async () => {
  const id = await creerUtilisateur('g2@test.com', 'garage');
  const r = await appeler('/garages/moi', 'PUT', cookiePour(id, 'garage'), PROFIL_VALIDE);
  assert.equal(r.statut, 200);
  assert.equal(r.corps.statut, 'en_attente');
  assert.equal(r.corps.nom, 'Garage Agdal');
});

test('la seconde sauvegarde modifie le même garage', async () => {
  const id = await creerUtilisateur('g3@test.com', 'garage');
  const premier = await appeler('/garages/moi', 'PUT', cookiePour(id, 'garage'), PROFIL_VALIDE);
  const second = await appeler('/garages/moi', 'PUT', cookiePour(id, 'garage'), { ...PROFIL_VALIDE, ville: 'Salé' });
  assert.equal(second.statut, 200);
  assert.equal(second.corps.id, premier.corps.id);
  assert.equal(second.corps.ville, 'Salé');
});

test('un garagiste ne modifie jamais le garage d\'un autre compte (T03.3)', async () => {
  const a = await creerUtilisateur('ga@test.com', 'garage');
  const b = await creerUtilisateur('gb@test.com', 'garage');
  await appeler('/garages/moi', 'PUT', cookiePour(a, 'garage'), PROFIL_VALIDE);
  await appeler('/garages/moi', 'PUT', cookiePour(b, 'garage'), { ...PROFIL_VALIDE, nom: 'Garage B' });
  const { rows } = await pool.query(
    'SELECT g.nom FROM garage g JOIN utilisateur u ON u.id = g.utilisateur_id WHERE u.email = $1',
    ['ga@test.com']
  );
  assert.equal(rows[0].nom, 'Garage Agdal');
});

test('sans jeton : accès refusé (401)', async () => {
  const r = await appeler('/garages/moi', 'PUT', null, PROFIL_VALIDE);
  assert.equal(r.statut, 401);
});

test('un client ne peut pas modifier un profil de garage (403)', async () => {
  const id = await creerUtilisateur('c1@test.com', 'client');
  const r = await appeler('/garages/moi', 'PUT', cookiePour(id, 'client'), PROFIL_VALIDE);
  assert.equal(r.statut, 403);
});

// ---- Prestations (T04.2, T04.3, T04.6) ----

async function garageAvecPrestation(email) {
  const id = await creerUtilisateur(email, 'garage');
  await appeler('/garages/moi', 'PUT', cookiePour(id, 'garage'), PROFIL_VALIDE);
  const cookie = cookiePour(id, 'garage');
  const p = await appeler('/prestations', 'POST', cookie, { type: 'vidange', duree_min: 60, prix_mad: 300 });
  return { id, cookie, prestation: p.corps };
}

test('une durée de 45 minutes est refusée (400)', async () => {
  const { cookie } = await garageAvecPrestation('p1@test.com');
  const r = await appeler('/prestations', 'POST', cookie, { type: 'freins', duree_min: 45, prix_mad: 200 });
  assert.equal(r.statut, 400);
});

test('un prix négatif est refusé (400)', async () => {
  const { cookie } = await garageAvecPrestation('p2@test.com');
  const r = await appeler('/prestations', 'POST', cookie, { type: 'freins', duree_min: 60, prix_mad: -1 });
  assert.equal(r.statut, 400);
});

test('une prestation valide est créée (201) puis listée', async () => {
  const { cookie } = await garageAvecPrestation('p3@test.com');
  const r = await appeler('/prestations', 'POST', cookie, { type: 'revision', duree_min: 90, prix_mad: 0 });
  assert.equal(r.statut, 201);
  const liste = await appeler('/prestations', 'GET', cookie);
  assert.equal(liste.corps.length, 2);
});

test('modifier une prestation d\'un autre garage est refusé (404)', async () => {
  const a = await garageAvecPrestation('pa@test.com');
  const b = await garageAvecPrestation('pb@test.com');
  const r = await appeler(`/prestations/${a.prestation.id}`, 'PUT', b.cookie,
    { type: 'freins', duree_min: 60, prix_mad: 100 });
  assert.equal(r.statut, 404);
});

test('supprimer une prestation d\'un autre garage est refusé (404)', async () => {
  const a = await garageAvecPrestation('pc@test.com');
  const b = await garageAvecPrestation('pd@test.com');
  const r = await appeler(`/prestations/${a.prestation.id}`, 'DELETE', b.cookie);
  assert.equal(r.statut, 404);
  const { rows } = await pool.query('SELECT 1 FROM prestation WHERE id = $1', [a.prestation.id]);
  assert.equal(rows.length, 1);
});

test('le propriétaire peut modifier et supprimer sa prestation', async () => {
  const a = await garageAvecPrestation('pe@test.com');
  const modif = await appeler(`/prestations/${a.prestation.id}`, 'PUT', a.cookie,
    { type: 'diagnostic', duree_min: 30, prix_mad: 150 });
  assert.equal(modif.statut, 200);
  assert.equal(modif.corps.type, 'diagnostic');
  const suppr = await appeler(`/prestations/${a.prestation.id}`, 'DELETE', a.cookie);
  assert.equal(suppr.statut, 204);
});

// ---- Suppression et rendez-vous (T04.4) ----

test('supprimer une prestation avec un rendez-vous à venir est refusé (409)', async () => {
  const a = await garageAvecPrestation('pf@test.com');
  await pool.query(
    "INSERT INTO rendez_vous (prestation_id, debut, statut) VALUES ($1, NOW() + INTERVAL '2 days', 'a_venir')",
    [a.prestation.id]
  );
  const r = await appeler(`/prestations/${a.prestation.id}`, 'DELETE', a.cookie);
  assert.equal(r.statut, 409);
  const { rows } = await pool.query('SELECT 1 FROM prestation WHERE id = $1', [a.prestation.id]);
  assert.equal(rows.length, 1);
});

test('supprimer une prestation sans rendez-vous est accepté (204)', async () => {
  const a = await garageAvecPrestation('pg@test.com');
  const r = await appeler(`/prestations/${a.prestation.id}`, 'DELETE', a.cookie);
  assert.equal(r.statut, 204);
});
