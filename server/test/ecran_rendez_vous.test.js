// Écran « Mes rendez-vous » (T11.5, SCRUM-86) : page servie et branchée sur les bonnes routes. Sans base.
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

test('la page Mes rendez-vous est servie en HTML', async () => {
  const r = await fetch(`${base}/mes-rendez-vous.html`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
});

test('la page charge la liste depuis GET /rendez-vous/moi', async () => {
  const html = await (await fetch(`${base}/mes-rendez-vous.html`)).text();
  assert.match(html, /fetch\('\/rendez-vous\/moi'/);
});

test('le bouton Annuler appelle PATCH /rendez-vous/:id/annuler après confirmation', async () => {
  const html = await (await fetch(`${base}/mes-rendez-vous.html`)).text();
  assert.match(html, /textContent = 'Annuler'/);
  assert.match(html, /method: 'PATCH'/);
  assert.match(html, /\/annuler'/);
  assert.match(html, /window\.confirm/);
});

test('la page n injecte pas de HTML des données : texte seulement', async () => {
  const html = await (await fetch(`${base}/mes-rendez-vous.html`)).text();
  assert.doesNotMatch(html, /innerHTML/);
});
