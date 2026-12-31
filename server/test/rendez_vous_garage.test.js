// Tests de l'annulation par le garage (T15.4, SCRUM-111). Le schéma db/*.sql doit être appliqué.
// Harnais identique à rendez_vous.test.js : le serveur est lancé en mémoire, la base est tronquée avant chaque test.
'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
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
  await pool.query('TRUNCATE creneau, rendez_vous, prestation, garage, utilisateur RESTART IDENTITY CASCADE');
});

async function creerUtilisateur(email, role) {
  const { rows } = await pool.query(
    'INSERT INTO utilisateur (nom, email, mot_de_passe, role) VALUES ($1, $2, $3, $4) RETURNING id',
    ['Test', email, 'haché-factice', role]
  );
  return rows[0].id;
}

async function creerGarage(utilisateurId, nom) {
  const { rows } = await pool.query(
    `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, statut)
     VALUES ($1, $2, '12 rue Oqba', 'Rabat', '9h-18h', 'valide') RETURNING id`,
    [utilisateurId, nom]
  );
  const garageId = rows[0].id;
  const { rows: p } = await pool.query(
    `INSERT INTO prestation (garage_id, type, duree_min, prix_mad) VALUES ($1, 'vidange', 60, 300)
     RETURNING id`,
    [garageId]
  );
  return { garageId, prestationId: p[0].id };
}

async function ouvrirCreneaux(garageId, debut, fin) {
  await pool.query(
    `INSERT INTO creneau (garage_id, debut)
     SELECT $1, g FROM generate_series($2::timestamp, $3::timestamp - interval '30 minutes', interval '30 minutes') g`,
    [garageId, debut, fin]
  );
}

function cookiePour(id, role) {
  return `jeton=${jwt.sign({ sub: id, role }, process.env.JWT_SECRET, { expiresIn: '2h' })}`;
}

async function appeler(chemin, methode, cookie, corps) {
  const reponse = await fetch(base + chemin, {
    method: methode,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const texte = await reponse.text();
  return { statut: reponse.status, corps: texte ? JSON.parse(texte) : null };
}

// Décor : un client réserve 1 h chez le garage A (créneaux 9h00 et 9h30) ; un second garage B existe.
async function decor() {
  const client = await creerUtilisateur('client@test.com', 'client');
  const gA = await creerUtilisateur('garageA@test.com', 'garage');
  const gB = await creerUtilisateur('garageB@test.com', 'garage');
  const garageA = await creerGarage(gA, 'Garage A');
  const garageB = await creerGarage(gB, 'Garage B');
  await ouvrirCreneaux(garageA.garageId, '2027-01-10T09:00', '2027-01-10T11:00');
  const reservation = await appeler('/rendez-vous', 'POST', cookiePour(client, 'client'),
    { garage_id: garageA.garageId, prestation_id: garageA.prestationId, debut: '2027-01-10T09:00' });
  assert.equal(reservation.statut, 201);
  return { client, gA, gB, garageA, garageB, rdvId: reservation.corps.id };
}

test('le garagiste annule un rendez-vous : les créneaux sont libérés (T15.4)', async () => {
  const d = await decor();
  const r = await appeler(`/rendez-vous/${d.rdvId}/statut`, 'PATCH', cookiePour(d.gA, 'garage'), { etat: 'annule' });
  assert.equal(r.statut, 200);
  assert.deepEqual(r.corps, { id: d.rdvId, etat: 'annule' });
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n FROM creneau WHERE rendez_vous_id IS NOT NULL OR statut = 'reserve'`
  );
  assert.equal(rows[0].n, 0, 'aucun créneau ne doit rester réservé');
});

test('après annulation par le garage, le client voit le rendez-vous annulé (T15.4)', async () => {
  const d = await decor();
  await appeler(`/rendez-vous/${d.rdvId}/statut`, 'PATCH', cookiePour(d.gA, 'garage'), { etat: 'annule' });
  const liste = await appeler('/rendez-vous/moi', 'GET', cookiePour(d.client, 'client'));
  assert.equal(liste.statut, 200);
  assert.equal(liste.corps[0].etat, 'annule');
});

test('un garage ne peut pas annuler le rendez-vous d un autre garage (T15.4)', async () => {
  const d = await decor();
  const r = await appeler(`/rendez-vous/${d.rdvId}/statut`, 'PATCH', cookiePour(d.gB, 'garage'), { etat: 'annule' });
  assert.equal(r.statut, 404);
  const { rows } = await pool.query('SELECT etat FROM rendez_vous WHERE id = $1', [d.rdvId]);
  assert.equal(rows[0].etat, 'a_confirmer', 'le rendez-vous du garage A ne doit pas changer');
  const { rows: c } = await pool.query(
    `SELECT count(*)::int AS n FROM creneau WHERE rendez_vous_id = $1 AND statut = 'reserve'`, [d.rdvId]
  );
  assert.equal(c[0].n, 2, 'les créneaux restent réservés');
});

test('un client ne peut pas utiliser la route de statut du garage (T15.4)', async () => {
  const d = await decor();
  const r = await appeler(`/rendez-vous/${d.rdvId}/statut`, 'PATCH', cookiePour(d.client, 'client'), { etat: 'annule' });
  assert.equal(r.statut, 403);
});
