// Tests unitaires de la logique de réservation (EN2.2) : pas de base, pas de réseau.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  ErreurMetier, nombreDeCreneaux, delaiSuffisant, RESERVATION_MIN_HEURES,
} = require('../src/services/reservation');

test('nombreDeCreneaux compte les créneaux de 30 minutes, arrondis au supérieur', () => {
  assert.equal(nombreDeCreneaux(30), 1);
  assert.equal(nombreDeCreneaux(60), 2);
  assert.equal(nombreDeCreneaux(45), 2);
});

test('delaiSuffisant refuse une annulation à moins de 2 heures du rendez-vous', () => {
  assert.equal(RESERVATION_MIN_HEURES, 2);
  const dans1h = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16);
  const dans3h = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 16);
  assert.equal(delaiSuffisant(dans1h), false);
  assert.equal(delaiSuffisant(dans3h), true);
});

test('ErreurMetier porte le statut HTTP et les données supplémentaires', () => {
  const e = new ErreurMetier(409, 'pris', { suggestions: ['2027-01-10T10:00'] });
  assert.equal(e.statut, 409);
  assert.equal(e.message, 'pris');
  assert.deepEqual(e.extra.suggestions, ['2027-01-10T10:00']);
});
