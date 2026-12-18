// Tests du jeu de données de test de la recherche (US07 : T07.6 ; RNF6).
// Vérifie que db/seed_garages_test.sql charge 500 garages validés, et qu'il est relançable sans doublon.
// Lancer avec : DATABASE_URL=... npm test (db/schema_garage.sql doit être appliqué).
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pool = require('../src/db');

const RACINE_DB = path.join(__dirname, '..', '..', 'db');
const SEED = fs.readFileSync(path.join(RACINE_DB, 'seed_garages_test.sql'), 'utf8');

before(async () => {
  await pool.query(fs.readFileSync(path.join(RACINE_DB, 'index_recherche.sql'), 'utf8'));
});

after(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('TRUNCATE creneau, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function compterGaragesTest() {
  const { rows } = await pool.query(
    "SELECT count(*)::int AS n FROM garage g JOIN utilisateur u ON u.id = g.utilisateur_id WHERE u.email LIKE 'garage-test-%@example.test' AND g.statut = 'valide'"
  );
  return rows[0].n;
}

test('le jeu de test charge 500 garages validés, chacun avec une prestation', async () => {
  await pool.query(SEED);
  assert.equal(await compterGaragesTest(), 500);
  const { rows } = await pool.query(
    'SELECT count(DISTINCT garage_id)::int AS n FROM prestation p JOIN garage g ON g.id = p.garage_id JOIN utilisateur u ON u.id = g.utilisateur_id WHERE u.email LIKE $1',
    ['garage-test-%@example.test']
  );
  assert.equal(rows[0].n, 500);
});

test('relancer le jeu de test ne crée aucun doublon', async () => {
  await pool.query(SEED);
  await pool.query(SEED);
  assert.equal(await compterGaragesTest(), 500);
});
