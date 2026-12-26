// Tests de l'envoi après COMMIT (US16 : T16.3). Base et SMTP remplacés par des factices.
'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../src/db');
const { definirTransport } = require('../src/services/courriel');
const { notifierRendezVous } = require('../src/services/notifications');

const details = {
  email: 'client@test.com',
  nom_client: 'Salma',
  garage: 'Garage Atlas',
  prestation: 'Vidange',
  debut: '2027-01-10T10:30',
};

let requeteOriginale;
let sortieOriginale;
let erreurOriginale;
let journal;

beforeEach(() => {
  requeteOriginale = pool.query;
  sortieOriginale = console.log;
  erreurOriginale = console.error;
  journal = [];
  console.log = (l) => journal.push(['info', l]);
  console.error = (l) => journal.push(['erreur', l]);
});

afterEach(() => {
  pool.query = requeteOriginale;
  console.log = sortieOriginale;
  console.error = erreurOriginale;
});

test('notifierRendezVous envoie le courriel de confirmation et journalise le succès', async () => {
  const envois = [];
  pool.query = async () => ({ rows: [details] });
  definirTransport({ sendMail: async (m) => { envois.push(m); return {}; } });

  const ok = await notifierRendezVous('confirmation', 7);

  assert.equal(ok, true);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].to, 'client@test.com');
  assert.match(envois[0].subject, /Demande de rendez-vous/);
  assert.equal(journal.length, 1);
  assert.match(journal[0][1], /"statut":"envoye"/);
});

test('le journal de succès contient le délai d envoi en millisecondes (T16.4)', async () => {
  pool.query = async () => ({ rows: [details] });
  definirTransport({ sendMail: async () => { await new Promise((r) => setTimeout(r, 30)); return {}; } });

  await notifierRendezVous('confirmation', 7);

  const entree = JSON.parse(journal[0][1]);
  assert.equal(typeof entree.duree_ms, 'number');
  assert.ok(entree.duree_ms >= 25, `délai trop court : ${entree.duree_ms}`);
});

test('mesurerDelai ne renvoie jamais de valeur négative', () => {
  const { mesurerDelai } = require('../src/services/notifications');
  assert.equal(mesurerDelai(1000, 1400), 400);
  assert.equal(mesurerDelai(2000, 1500), 0);
});

test('une panne SMTP ne lève pas d exception et est journalisée en erreur', async () => {
  pool.query = async () => ({ rows: [details] });
  definirTransport({ sendMail: async () => { throw new Error('SMTP indisponible'); } });

  const ok = await notifierRendezVous('annulation', 7);

  assert.equal(ok, false);
  assert.equal(journal[0][0], 'erreur');
  assert.match(journal[0][1], /"statut":"echec"/);
  assert.match(journal[0][1], /SMTP indisponible/);
});

test('un rendez-vous introuvable ne provoque ni envoi ni exception', async () => {
  let envoye = false;
  pool.query = async () => ({ rows: [] });
  definirTransport({ sendMail: async () => { envoye = true; } });

  const ok = await notifierRendezVous('confirmation', 999);

  assert.equal(ok, false);
  assert.equal(envoye, false);
  assert.match(journal[0][1], /"statut":"ignore"/);
});
