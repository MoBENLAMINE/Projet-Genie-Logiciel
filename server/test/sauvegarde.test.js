// Tests de la rotation des sauvegardes (T19.3). Les appels à pg_dump et pg_restore ne sont pas lancés ici.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { nomSauvegarde, listerSauvegardes, aSupprimer, COPIES_CONSERVEES } = require('../scripts/sauvegarde');

test('le nom de sauvegarde est horodaté au format garage_rabat_AAAAMMJJ-HHMMSS.dump', () => {
  const nom = nomSauvegarde(new Date(2027, 0, 5, 3, 4, 9));
  assert.equal(nom, 'garage_rabat_20270105-030409.dump');
});

test('on conserve 7 copies : la rotation ne garde que les 7 plus récentes', () => {
  assert.equal(COPIES_CONSERVEES, 7);
  const fichiers = Array.from({ length: 9 }, (_, i) => `garage_rabat_2027010${i + 1}-120000.dump`);
  const supprimes = aSupprimer(fichiers);
  assert.equal(supprimes.length, 2);
  assert.deepEqual(supprimes, [fichiers[0], fichiers[1]]);
});

test('une seule sauvegarde n est jamais supprimée', () => {
  assert.deepEqual(aSupprimer(['garage_rabat_20270101-000000.dump']), []);
});

test('listerSauvegardes ignore les fichiers qui ne suivent pas le format', () => {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'sauvegardes-'));
  fs.writeFileSync(path.join(dossier, 'garage_rabat_20270102-010000.dump'), '');
  fs.writeFileSync(path.join(dossier, 'garage_rabat_20270101-010000.dump'), '');
  fs.writeFileSync(path.join(dossier, 'notes.txt'), '');
  assert.deepEqual(listerSauvegardes(dossier), [
    'garage_rabat_20270101-010000.dump',
    'garage_rabat_20270102-010000.dump',
  ]);
  fs.rmSync(dossier, { recursive: true, force: true });
});
