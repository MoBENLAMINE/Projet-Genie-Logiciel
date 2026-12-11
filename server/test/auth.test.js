// Tests de l'authentification : inscription (T01.2, T01.3, T01.4) et connexion (T02.1, T02.3, T02.4).
// Lancer avec : DATABASE_URL=... JWT_SECRET=... npm test (le schéma db/schema_garage.sql doit être appliqué).
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cookieParser = require('cookie-parser');
const pool = require('../src/db');
const app = require('../src/app');
const { creerAuth } = require('../src/routes/auth');

let serveur;
let base;
let serveurLimite;
let baseLimite;

function demarrer(instance) {
  return new Promise((ok) => {
    const s = instance.listen(0, () => ok({ s, url: `http://127.0.0.1:${s.address().port}` }));
  });
}

before(async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
  ({ s: serveur, url: base } = await demarrer(app));
  // Application de test avec une limite de 3 tentatives, pour vérifier le blocage sans 10 requêtes.
  const limitee = express();
  limitee.use(express.json());
  limitee.use(cookieParser());
  limitee.use('/auth', creerAuth({ limite: 3 }));
  ({ s: serveurLimite, url: baseLimite } = await demarrer(limitee));
});

after(async () => {
  await new Promise((ok) => serveur.close(ok));
  await new Promise((ok) => serveurLimite.close(ok));
  await pool.end();
});

beforeEach(async () => {
  await pool.query('TRUNCATE prestation, creneau, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function appeler(url, chemin, methode, corps) {
  const reponse = await fetch(url + chemin, {
    method: methode,
    headers: { 'Content-Type': 'application/json' },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await reponse.text();
  return { statut: reponse.status, corps: texte ? JSON.parse(texte) : null, entetes: reponse.headers };
}

const INSCRIPTION = { nom: 'Sara Client', email: 'sara@test.com', mot_de_passe: 'motdepasse123' };

test('inscription valide : 201, mot de passe haché en argon2id (T01.2, T01.3)', async () => {
  const r = await appeler(base, '/auth/inscription', 'POST', INSCRIPTION);
  assert.equal(r.statut, 201);
  assert.equal(r.corps.email, 'sara@test.com');
  assert.equal(r.corps.mot_de_passe, undefined);
  const { rows } = await pool.query('SELECT mot_de_passe FROM utilisateur WHERE email = $1', ['sara@test.com']);
  assert.match(rows[0].mot_de_passe, /^\$argon2id\$/);
  assert.notEqual(rows[0].mot_de_passe, INSCRIPTION.mot_de_passe);
});

test('un e-mail invalide ou un mot de passe trop court sont refusés (400)', async () => {
  const sansArobase = await appeler(base, '/auth/inscription', 'POST', { ...INSCRIPTION, email: 'pas-un-mail' });
  assert.equal(sansArobase.statut, 400);
  const courtMdp = await appeler(base, '/auth/inscription', 'POST', { ...INSCRIPTION, mot_de_passe: 'court' });
  assert.equal(courtMdp.statut, 400);
});

test('un e-mail déjà utilisé, même en majuscules, renvoie 409 (T01.4)', async () => {
  await appeler(base, '/auth/inscription', 'POST', INSCRIPTION);
  const r = await appeler(base, '/auth/inscription', 'POST', { ...INSCRIPTION, email: 'SARA@test.com' });
  assert.equal(r.statut, 409);
});

test('connexion valide : 200 et cookie « jeton » de 2 heures (T02.1)', async () => {
  await appeler(base, '/auth/inscription', 'POST', INSCRIPTION);
  const r = await appeler(base, '/auth/connexion', 'POST', { email: 'sara@test.com', mot_de_passe: INSCRIPTION.mot_de_passe });
  assert.equal(r.statut, 200);
  const cookie = r.entetes.get('set-cookie');
  assert.match(cookie, /^jeton=/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Max-Age=7200/);
});

test('mauvais mot de passe ou compte inconnu : 401 dans les deux cas', async () => {
  await appeler(base, '/auth/inscription', 'POST', INSCRIPTION);
  const mauvais = await appeler(base, '/auth/connexion', 'POST', { email: 'sara@test.com', mot_de_passe: 'faux-mot-de-passe' });
  const inconnu = await appeler(base, '/auth/connexion', 'POST', { email: 'nobody@test.com', mot_de_passe: 'faux-mot-de-passe' });
  assert.equal(mauvais.statut, 401);
  assert.equal(inconnu.statut, 401);
});

test('après 3 tentatives dans la fenêtre, la quatrième est bloquée (429, T02.3)', async () => {
  for (let i = 0; i < 3; i += 1) {
    const r = await appeler(baseLimite, '/auth/connexion', 'POST', { email: 'x@test.com', mot_de_passe: 'nimporte' });
    assert.equal(r.statut, 401);
  }
  const bloquee = await appeler(baseLimite, '/auth/connexion', 'POST', { email: 'x@test.com', mot_de_passe: 'nimporte' });
  assert.equal(bloquee.statut, 429);
});

test('déconnexion : 204 et cookie effacé (T02.4)', async () => {
  const r = await appeler(base, '/auth/deconnexion', 'POST');
  assert.equal(r.statut, 204);
  assert.match(r.entetes.get('set-cookie'), /jeton=;/);
});
