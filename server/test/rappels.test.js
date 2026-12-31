// Tests des rappels 24 h (US17). Base et SMTP remplacés par des factices : aucun envoi réel.
'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const pool = require('../src/db');
const { definirTransport } = require('../src/services/courriel');
const { envoyerRappelsDus } = require('../src/services/rappels');
const { gabaritRappel } = require('../src/services/gabarits');
const app = require('../src/app');

const donnees = {
  nomClient: 'Salma',
  nomGarage: 'Garage Atlas',
  prestation: 'Vidange',
  debut: '2027-01-10T10:30',
};

let requeteOriginale;
let sortieOriginale;
let erreurOriginale;
let secretOriginal;
let requetes;
let envois;
let echecPour;

// Faux pool : réclamation -> ids 7 et 8, détails du rendez-vous, et annulations de réclamation.
function fauxPool(sql, params) {
  requetes.push({ sql, params });
  if (sql.includes('UPDATE rendez_vous SET rappel_envoye_le = (now')) {
    return { rows: [{ id: 7 }, { id: 8 }] };
  }
  if (sql.includes('SELECT u.email')) {
    return { rows: [{ ...donnees, email: `client${params[0]}@test.com` }] };
  }
  return { rows: [] };
}

beforeEach(() => {
  requeteOriginale = pool.query;
  sortieOriginale = console.log;
  erreurOriginale = console.error;
  secretOriginal = process.env.CRON_SECRET;
  requetes = [];
  envois = [];
  echecPour = null;
  console.log = () => {};
  console.error = () => {};
  pool.query = async (sql, params) => fauxPool(sql, params);
  definirTransport({
    sendMail: async (m) => {
      if (echecPour && m.to === echecPour) throw new Error('SMTP indisponible');
      envois.push(m);
      return {};
    },
  });
});

afterEach(() => {
  pool.query = requeteOriginale;
  console.log = sortieOriginale;
  console.error = erreurOriginale;
  if (secretOriginal === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = secretOriginal;
});

test('le gabarit de rappel annonce un rendez-vous pour demain, avec le garage et la date', () => {
  const { sujet, texte } = gabaritRappel(donnees);
  assert.equal(sujet, 'Rappel : rendez-vous demain chez Garage Atlas');
  assert.match(texte, /^Bonjour Salma,/);
  assert.match(texte, /vous avez rendez-vous demain chez Garage Atlas/);
  assert.match(texte, /Date et heure : dimanche 10 janvier 2027 à 10:30/);
  assert.match(texte, /Garabat$/m);
});

test('la réclamation ne vise que les rendez-vous confirmés, dans la fenêtre 23-25 h, sans rappel déjà envoyé', async () => {
  await envoyerRappelsDus();
  const reclamation = requetes.find((r) => r.sql.includes('UPDATE rendez_vous SET rappel_envoye_le = (now'));
  assert.match(reclamation.sql, /etat = 'confirme'/);
  assert.match(reclamation.sql, /rappel_envoye_le IS NULL/);
  assert.match(reclamation.sql, /FOR UPDATE SKIP LOCKED/);
  assert.deepEqual(reclamation.params, [23, 25, 200]);
});

test('chaque rendez-vous réclamé reçoit un rappel et le bilan est exact', async () => {
  const bilan = await envoyerRappelsDus();
  assert.deepEqual(bilan, { trouves: 2, envoyes: 2, echecs: 0 });
  assert.equal(envois.length, 2);
  assert.equal(envois[0].to, 'client7@test.com');
  assert.match(envois[0].subject, /^Rappel : rendez-vous demain/);
  assert.equal(requetes.some((r) => r.sql.includes('SET rappel_envoye_le = NULL')), false);
});

test('un envoi raté annule la réclamation pour que l exécution suivante réessaie', async () => {
  echecPour = 'client8@test.com';
  const bilan = await envoyerRappelsDus();
  assert.deepEqual(bilan, { trouves: 2, envoyes: 1, echecs: 1 });
  const annulation = requetes.find((r) => r.sql.includes('SET rappel_envoye_le = NULL'));
  assert.ok(annulation, 'la réclamation doit être annulée');
  assert.deepEqual(annulation.params, [8]);
});

test('la route /taches/rappels refuse sans CRON_SECRET configuré', async () => {
  delete process.env.CRON_SECRET;
  const { status } = await appeler(app, { entete: 'Bearer nimporte' });
  assert.equal(status, 503);
  assert.equal(requetes.length, 0);
});

test('la route /taches/rappels refuse un mauvais jeton, sans rien envoyer', async () => {
  process.env.CRON_SECRET = 'secret-de-test-123';
  const sansJeton = await appeler(app, {});
  const mauvais = await appeler(app, { entete: 'Bearer autre-valeur' });
  assert.equal(sansJeton.status, 401);
  assert.equal(mauvais.status, 401);
  assert.equal(envois.length, 0);
});

test('la route /taches/rappels envoie les rappels avec le bon jeton', async () => {
  process.env.CRON_SECRET = 'secret-de-test-123';
  const { status, corps } = await appeler(app, { entete: 'Bearer secret-de-test-123' });
  assert.equal(status, 200);
  assert.deepEqual(JSON.parse(corps), { trouves: 2, envoyes: 2, echecs: 0 });
  assert.equal(envois.length, 2);
});

async function appeler(application, { entete }) {
  const serveur = http.createServer(application);
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  try {
    const { port } = serveur.address();
    const headers = entete ? { Authorization: entete } : {};
    const reponse = await fetch(`http://127.0.0.1:${port}/taches/rappels`, { method: 'POST', headers });
    return { status: reponse.status, corps: await reponse.text() };
  } finally {
    await new Promise((r) => serveur.close(r));
  }
}
