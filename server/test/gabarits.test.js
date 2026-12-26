// Tests des gabarits de courriel (US16 : T16.2). Aucun accès à la base ni envoi réel.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gabaritConfirmation, gabaritAnnulation, gabaritRendezVousConfirme, formaterDebut } = require('../src/services/gabarits');

const donnees = {
  nomClient: 'Salma',
  nomGarage: 'Garage Atlas',
  prestation: 'Vidange',
  debut: '2027-01-10T10:30',
};

test('formaterDebut transforme AAAA-MM-JJTHH:MM en date et heure lisibles', () => {
  assert.equal(formaterDebut('2027-01-10T10:30'), 'dimanche 10 janvier 2027 à 10:30');
  assert.equal(formaterDebut('2026-12-29T14:00'), 'mardi 29 décembre 2026 à 14:00');
  assert.equal(formaterDebut('2027-01-01T09:00'), 'vendredi 1er janvier 2027 à 09:00');
});

test('le gabarit de confirmation contient le garage, la prestation, la date et le nom du client', () => {
  const { sujet, texte } = gabaritConfirmation(donnees);
  assert.equal(sujet, 'Demande de rendez-vous enregistrée chez Garage Atlas');
  assert.match(texte, /^Bonjour Salma,/);
  assert.match(texte, /Le garage doit encore la confirmer\./);
  assert.doesNotMatch(texte, /confirmé\.$/m);
  assert.match(texte, /Garabat$/m);
  assert.match(texte, /Garage : Garage Atlas/);
  assert.match(texte, /Prestation : Vidange/);
  assert.match(texte, /Date et heure : dimanche 10 janvier 2027 à 10:30/);
});

test('le gabarit d annulation annonce l annulation et rappelle le délai de 2 heures', () => {
  const { sujet, texte } = gabaritAnnulation(donnees);
  assert.equal(sujet, 'Annulation de votre rendez-vous chez Garage Atlas');
  assert.match(texte, /Votre rendez-vous a été annulé\./);
  assert.match(texte, /au moins 2 heures avant/);
});

test('le gabarit de confirmation par le garage dit que le rendez-vous est confirmé', () => {
  const { sujet, texte } = gabaritRendezVousConfirme(donnees);
  assert.equal(sujet, 'Votre rendez-vous est confirmé chez Garage Atlas');
  assert.match(texte, /^Bonjour Salma,/);
  assert.match(texte, /Garage Atlas a confirmé votre rendez-vous\./);
  assert.match(texte, /Date et heure : dimanche 10 janvier 2027 à 10:30/);
  assert.match(texte, /Garabat$/m);
});
