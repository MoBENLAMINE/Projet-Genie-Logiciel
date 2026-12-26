// Tests de la validation des garages par l'administrateur (écran 11 de la maquette 2027).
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

async function creerGarage(utilisateurId, nom = 'Garage Agdal') {
  const { rows } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires) VALUES ($1, $2, '12 rue Oqba', 'Rabat', '9h-18h') RETURNING id`,
    [utilisateurId, nom]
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

async function statutEnBase(id) {
  const { rows } = await pool.query('SELECT statut FROM garage WHERE id = $1', [id]);
  return rows[0].statut;
}

test('sans jeton, la liste des garages à valider est refusée (401)', async () => {
  const r = await appeler('/admin/garages', 'GET');
  assert.equal(r.statut, 401);
});

test('un garagiste ne peut pas valider un garage (403)', async () => {
  const u = await creerUtilisateur('g1@test.com', 'garage');
  const garage = await creerGarage(u);
  const r = await appeler(`/admin/garages/${garage}/statut`, 'PATCH', cookiePour(u, 'garage'), { statut: 'valide' });
  assert.equal(r.statut, 403);
  assert.equal(await statutEnBase(garage), 'en_attente');
});

test('un client ne voit pas la liste des garages (403)', async () => {
  const u = await creerUtilisateur('c1@test.com', 'client');
  const r = await appeler('/admin/garages', 'GET', cookiePour(u, 'client'));
  assert.equal(r.statut, 403);
});

test("l'administrateur voit les garages en attente avec l'e-mail du garagiste", async () => {
  const admin = await creerUtilisateur('admin@test.com', 'administrateur');
  const g = await creerUtilisateur('g2@test.com', 'garage');
  await creerGarage(g, 'Garage MIS1');
  const r = await appeler('/admin/garages?statut=en_attente', 'GET', cookiePour(admin, 'administrateur'));
  assert.equal(r.statut, 200);
  assert.equal(r.corps.length, 1);
  assert.equal(r.corps[0].nom, 'Garage MIS1');
  assert.equal(r.corps[0].email_garagiste, 'g2@test.com');
});

test("un statut de filtre inconnu est refusé (400)", async () => {
  const admin = await creerUtilisateur('admin2@test.com', 'administrateur');
  const r = await appeler('/admin/garages?statut=n_importe_quoi', 'GET', cookiePour(admin, 'administrateur'));
  assert.equal(r.statut, 400);
});

test("l'administrateur valide un garage, qui apparaît alors dans la recherche publique", async () => {
  const admin = await creerUtilisateur('admin3@test.com', 'administrateur');
  const g = await creerUtilisateur('g3@test.com', 'garage');
  const garage = await creerGarage(g);
  const r = await appeler(`/admin/garages/${garage}/statut`, 'PATCH', cookiePour(admin, 'administrateur'), { statut: 'valide' });
  assert.equal(r.statut, 200);
  assert.equal(r.corps.statut, 'valide');
  assert.equal(await statutEnBase(garage), 'valide');
});

test("l'administrateur refuse un garage", async () => {
  const admin = await creerUtilisateur('admin4@test.com', 'administrateur');
  const g = await creerUtilisateur('g4@test.com', 'garage');
  const garage = await creerGarage(g);
  const r = await appeler(`/admin/garages/${garage}/statut`, 'PATCH', cookiePour(admin, 'administrateur'), { statut: 'refuse' });
  assert.equal(r.statut, 200);
  assert.equal(await statutEnBase(garage), 'refuse');
});

test('un statut hors liste est refusé (400) et ne modifie rien', async () => {
  const admin = await creerUtilisateur('admin5@test.com', 'administrateur');
  const g = await creerUtilisateur('g5@test.com', 'garage');
  const garage = await creerGarage(g);
  const r = await appeler(`/admin/garages/${garage}/statut`, 'PATCH', cookiePour(admin, 'administrateur'), { statut: 'supprime' });
  assert.equal(r.statut, 400);
  assert.equal(await statutEnBase(garage), 'en_attente');
});

test('un garage inexistant renvoie 404', async () => {
  const admin = await creerUtilisateur('admin6@test.com', 'administrateur');
  const r = await appeler('/admin/garages/999999/statut', 'PATCH', cookiePour(admin, 'administrateur'), { statut: 'valide' });
  assert.equal(r.statut, 404);
});

test("l'inscription publique ne permet pas de créer un administrateur", async () => {
  const r = await appeler('/auth/inscription', 'POST', null, {
    nom: 'Pirate', email: 'pirate@test.com', mot_de_passe: 'motdepasse123', role: 'administrateur',
  });
  assert.equal(r.statut, 400);
});
