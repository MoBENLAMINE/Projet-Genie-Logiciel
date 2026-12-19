// Garde-fou du test de concurrence (T10.4). Le script lui-même exige une base de test (voir scripts/).
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { estBaseDeTest, NB_DEMANDES } = require('../scripts/test_concurrence');

test('le test de concurrence lance 50 demandes en parallèle', () => {
  assert.equal(NB_DEMANDES, 50);
});

test('une base dont le nom contient « test » est acceptée', () => {
  assert.equal(estBaseDeTest('postgres://u:p@localhost:5432/garage_rabat_test'), true);
});

test('une base de production n est pas acceptée par le garde-fou', () => {
  assert.equal(estBaseDeTest('postgres://u:p@localhost:5432/garage_rabat'), false);
  assert.equal(estBaseDeTest('URL invalide'), false);
});
