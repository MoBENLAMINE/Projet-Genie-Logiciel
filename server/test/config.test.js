// Tests du contrôle de configuration et des secrets (T19.2). Aucun accès à la base.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { problemesDeConfiguration } = require('../src/config');

const SECRET_OK = 'x'.repeat(40);

test('une configuration complète ne signale aucun problème', () => {
  const env = { DATABASE_URL: 'postgres://u:p@h/db', JWT_SECRET: SECRET_OK };
  assert.deepEqual(problemesDeConfiguration(env), []);
});

test('une variable requise absente est signalée par son nom, sans valeur', () => {
  const problemes = problemesDeConfiguration({ JWT_SECRET: SECRET_OK });
  assert.equal(problemes.length, 1);
  assert.match(problemes[0], /DATABASE_URL est absente/);
});

test('un JWT_SECRET trop court est refusé', () => {
  const problemes = problemesDeConfiguration({ DATABASE_URL: 'x', JWT_SECRET: 'court' });
  assert.equal(problemes.length, 1);
  assert.match(problemes[0], /au moins 32 caractères/);
  assert.ok(!problemes[0].includes('court'), 'la valeur du secret ne doit pas apparaître');
});

test('le modèle .env.example ne contient aucune valeur réelle de secret', () => {
  const contenu = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
  assert.match(contenu, /^JWT_SECRET=remplacer/m);
  assert.match(contenu, /^DATABASE_URL=postgres:\/\/UTILISATEUR:MOT_DE_PASSE@/m);
});

test('le fichier .gitignore exclut .env mais pas le modèle .env.example', () => {
  const gitignore = fs.readFileSync(path.join(__dirname, '..', '..', '.gitignore'), 'utf8').split(/\r?\n/);
  assert.ok(gitignore.includes('.env'));
  assert.ok(gitignore.includes('!.env.example'));
});
