// Tests des en-têtes de sécurité et du CORS (T19.1). Application Express minimale, sans base.
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { configurerSecurite, originesDepuisEnv } = require('../src/securite');

let serveur;
let base;

before(async () => {
  const app = express();
  configurerSecurite(app, { origines: ['https://garage.example.test'] });
  app.get('/ping', (req, res) => res.json({ ok: true }));
  await new Promise((ok) => {
    serveur = app.listen(0, () => {
      base = `http://127.0.0.1:${serveur.address().port}`;
      ok();
    });
  });
});

after(async () => {
  await new Promise((ok) => serveur.close(ok));
});

test('originesDepuisEnv découpe la liste et ignore les espaces et les vides', () => {
  assert.deepEqual(originesDepuisEnv(' https://a.fr , ,https://b.fr '), ['https://a.fr', 'https://b.fr']);
  assert.deepEqual(originesDepuisEnv(undefined), []);
});

test('helmet ajoute les en-têtes de sécurité et masque X-Powered-By', async () => {
  const r = await fetch(`${base}/ping`);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('CORS autorise l origine configurée avec les identifiants', async () => {
  const r = await fetch(`${base}/ping`, { headers: { Origin: 'https://garage.example.test' } });
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://garage.example.test');
  assert.equal(r.headers.get('access-control-allow-credentials'), 'true');
});

test('CORS n autorise pas une origine étrangère', async () => {
  const r = await fetch(`${base}/ping`, { headers: { Origin: 'https://attaque.example.test' } });
  assert.equal(r.headers.get('access-control-allow-origin'), null);
});
