// Connexion de l'administrateur (POST /auth/connexion-administrateur) : seul un compte administrateur entre.
// Lancer avec : DATABASE_URL=... JWT_SECRET=... npm test (le schéma db/schema_garage.sql doit être appliqué).
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const argon2 = require('argon2');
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
  const hache = await argon2.hash('motdepasse-test-1', { type: argon2.argon2id });
  await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4), ($5, $6, $3, $7)',
    ['Admin', 'admin@test.com', hache, 'administrateur', 'Client', 'client@test.com', 'client']
  );
});

async function connexionAdmin(email, motDePasse) {
  const reponse = await fetch(`${base}/auth/connexion-administrateur`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, mot_de_passe: motDePasse }),
  });
  return { statut: reponse.status, corps: await reponse.json(), cookie: reponse.headers.get('set-cookie') };
}

test("un administrateur entre avec son e-mail et son mot de passe, et reçoit le cookie", async () => {
  const r = await connexionAdmin('admin@test.com', 'motdepasse-test-1');
  assert.equal(r.statut, 200);
  assert.equal(r.corps.role, 'administrateur');
  assert.match(r.cookie, /^jeton=/);
});

test("un client ne peut pas entrer par la connexion administrateur (403, aucun cookie)", async () => {
  const r = await connexionAdmin('client@test.com', 'motdepasse-test-1');
  assert.equal(r.statut, 403);
  assert.equal(r.corps.erreur, 'Ce compte n’est pas un compte administrateur.');
  assert.equal(r.cookie, null);
});

test("un mauvais mot de passe administrateur est refusé (401)", async () => {
  const r = await connexionAdmin('admin@test.com', 'mauvais-mot-de-passe');
  assert.equal(r.statut, 401);
  assert.equal(r.cookie, null);
});

test("la connexion client ordinaire marche toujours pour le client", async () => {
  const reponse = await fetch(`${base}/auth/connexion`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'client@test.com', mot_de_passe: 'motdepasse-test-1' }),
  });
  assert.equal(reponse.status, 200);
});
