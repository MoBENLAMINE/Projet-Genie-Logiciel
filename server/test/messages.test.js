// Relecture des textes de l'API (T18.2) : cohérence des apostrophes et des messages d'erreur.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RACINE = path.join(__dirname, '..');

// Tous les fichiers source du serveur, récursivement.
function fichiersSource(dossier) {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = path.join(dossier, e.name);
    return e.isDirectory() ? fichiersSource(chemin) : [chemin];
  });
}

test('les textes du serveur utilisent l apostrophe droite, sans apostrophe typographique', () => {
  const fautifs = fichiersSource(path.join(RACINE, 'src'))
    .filter((f) => f.endsWith('.js'))
    .filter((f) => fs.readFileSync(f, 'utf8').includes('\u2019'))
    .map((f) => path.relative(RACINE, f));
  assert.deepEqual(fautifs, []);
});

test('le message de prestation hors garage est relu', () => {
  const source = fs.readFileSync(path.join(RACINE, 'src/routes/rendezvous.js'), 'utf8');
  assert.match(source, /Cette prestation n'appartient pas à ce garage\./);
});

test('le message de changement tardif est relu', () => {
  const source = fs.readFileSync(path.join(RACINE, 'src/routes/rendezvous.js'), 'utf8');
  assert.match(source, /Le changement n'est plus possible moins de 2 heures avant le rendez-vous\./);
});

test('le message de créneau pris est relu dans le service et dans le contrat', () => {
  const service = fs.readFileSync(path.join(RACINE, 'src/services/reservation.js'), 'utf8');
  const contrat = fs.readFileSync(path.join(RACINE, '..', 'docs/contrat_api_rendez_vous.md'), 'utf8');
  const message = "Ce créneau est déjà pris. Voici d'autres créneaux disponibles.";
  assert.ok(service.includes(message));
  assert.ok(contrat.includes(message));
});
