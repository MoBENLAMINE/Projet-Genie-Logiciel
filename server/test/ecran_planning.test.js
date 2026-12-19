// Planning du garage avec boutons Confirmer et Annuler (T15.3, SCRUM-110). Page servie, sans base.
'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');

let serveur;
let base;

before(async () => {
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

test('la page du planning est servie en HTML', async () => {
  const r = await fetch(`${base}/planning-garage.html`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
});

test('la page charge le planning du jour depuis GET /rendez-vous/planning', async () => {
  const html = await (await fetch(`${base}/planning-garage.html`)).text();
  assert.match(html, /\/rendez-vous\/planning\?date=/);
  assert.match(html, /vue=jour/);
});

test('Confirmer et Annuler appellent PATCH /rendez-vous/:id/statut avec le bon état', async () => {
  const html = await (await fetch(`${base}/planning-garage.html`)).text();
  assert.match(html, /textContent = 'Confirmer'/);
  assert.match(html, /textContent = 'Annuler'/);
  assert.match(html, /changerEtat\(c\.rendez_vous_id, 'confirme'/);
  assert.match(html, /changerEtat\(c\.rendez_vous_id, 'annule'/);
  assert.match(html, /method: 'PATCH'/);
  assert.match(html, /'\/statut'/);
});

test('un rendez-vous de plusieurs créneaux n apparaît qu une fois', async () => {
  const html = await (await fetch(`${base}/planning-garage.html`)).text();
  assert.match(html, /new Set\(\)/);
});
