// Tests des gabarits de courriel (US16 : T16.2). Aucun accès à la base ni envoi réel.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gabaritConfirmation, gabaritAnnulation, formaterDebut } = require('../src/services/gabarits');

const donnees = {
  nomClient: 'Salma',
  nomGarage: 'Garage Atlas',
  prestation: 'Vidange',
  debut: '2027-01-10T10:30',
};

test('formaterDebut transforme AAAA-MM-JJTHH:MM en date et heure lisibles', () => {
  assert.equal(formaterDebut('2027-01-10T10:30'), '2027-01-10 à 10:30');
});

test('le gabarit de confirmation contient le garage, la prestation, la date et le nom du client', () => {
  const { sujet, texte } = gabaritConfirmation(donnees);
  assert.equal(sujet, 'Confirmation de votre rendez-vous chez Garage Atlas');
  assert.match(texte, /^Bonjour Salma,/);
  assert.match(texte, /Votre rendez-vous est confirmé\./);
  assert.match(texte, /Garage : Garage Atlas/);
  assert.match(texte, /Prestation : Vidange/);
  assert.match(texte, /Date et heure : 2027-01-10 à 10:30/);
});

test('le gabarit d annulation annonce l annulation et rappelle le délai de 2 heures', () => {
  const { sujet, texte } = gabaritAnnulation(donnees);
  assert.equal(sujet, 'Annulation de votre rendez-vous chez Garage Atlas');
  assert.match(texte, /Votre rendez-vous a été annulé\./);
  assert.match(texte, /au moins 2 heures avant/);
});
