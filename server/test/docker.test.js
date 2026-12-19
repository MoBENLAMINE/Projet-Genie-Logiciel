// Tests statiques des fichiers Docker (EN1.1). Aucune image n'est construite ni lancée.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const lire = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('le Dockerfile part d une image Node 20 et installe seulement les dépendances de production', () => {
  const d = lire('Dockerfile');
  assert.match(d, /^FROM node:20/m);
  assert.match(d, /npm ci --omit=dev/);
});

test('le Dockerfile tourne sans root et lance src/server.js', () => {
  const d = lire('Dockerfile');
  assert.match(d, /^USER node$/m);
  assert.match(d, /CMD \["node", "src\/server.js"\]/);
  assert.match(d, /^EXPOSE 3000$/m);
});

test('le Dockerfile ne copie aucun fichier .env', () => {
  const d = lire('Dockerfile');
  assert.doesNotMatch(d, /COPY .*\.env/);
});

test('docker-compose déclare l API et PostgreSQL, sans secret écrit en clair', () => {
  const c = lire('docker-compose.yml');
  assert.match(c, /^services:/m);
  assert.match(c, /^ {2}api:/m);
  assert.match(c, /^ {2}db:/m);
  assert.match(c, /POSTGRES_PASSWORD: \$\{POSTGRES_PASSWORD:\?/);
  assert.doesNotMatch(c, /JWT_SECRET:\s*\S/);
});

test('.dockerignore exclut .env et les sauvegardes du contexte de build', () => {
  const di = lire('.dockerignore').split(/\r?\n/);
  assert.ok(di.includes('.env'));
  assert.ok(di.includes('sauvegardes'));
});
