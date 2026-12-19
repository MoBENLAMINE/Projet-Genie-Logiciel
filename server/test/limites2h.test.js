// Limites des 2 heures (T11.6, SCRUM-87) : annulation et changement refusés en deçà de 2 heures.
// Tests unitaires de delaiSuffisant, sans base. Les dates sont exprimées en UTC, format AAAA-MM-JJTHH:MM.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { delaiSuffisant, RESERVATION_MIN_HEURES } = require('../src/services/reservation');

// Date de rendez-vous située `minutes` après maintenant, au format attendu (minutes entières).
function dans(minutes) {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString().slice(0, 16);
}

test('la limite est de 2 heures', () => {
  assert.equal(RESERVATION_MIN_HEURES, 2);
});

test('à 1 h 59 du rendez-vous, l annulation et le changement sont refusés', () => {
  assert.equal(delaiSuffisant(dans(119)), false);
});

test('à 2 h 01 du rendez-vous, l annulation et le changement sont acceptés', () => {
  assert.equal(delaiSuffisant(dans(121)), true);
});

test('un rendez-vous déjà passé est refusé', () => {
  assert.equal(delaiSuffisant(dans(-30)), false);
});
