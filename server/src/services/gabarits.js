// Gabarits des e-mails de rendez-vous (US16 : T16.2) : confirmation et annulation.
// Ce module ne fait que construire le sujet et le texte ; l'envoi reste dans services/courriel.js.
'use strict';

const { RESERVATION_MIN_HEURES } = require('./reservation');

// 'AAAA-MM-JJTHH:MM' -> 'AAAA-MM-JJ à HH:MM'
function formaterDebut(debutIso) {
  const [date, heure] = String(debutIso).split('T');
  return `${date} à ${heure}`;
}

function pied() {
  return [
    '',
    `Pour toute annulation ou tout changement, il faut agir au moins ${RESERVATION_MIN_HEURES} heures avant le rendez-vous.`,
    '',
    'Garage Rabat',
  ].join('\n');
}

function gabaritConfirmation({ nomClient, nomGarage, prestation, debut }) {
  return {
    sujet: `Confirmation de votre rendez-vous chez ${nomGarage}`,
    texte: [
      `Bonjour ${nomClient},`,
      '',
      'Votre rendez-vous est confirmé.',
      `Garage : ${nomGarage}`,
      `Prestation : ${prestation}`,
      `Date et heure : ${formaterDebut(debut)}`,
      pied(),
    ].join('\n'),
  };
}

function gabaritAnnulation({ nomClient, nomGarage, prestation, debut }) {
  return {
    sujet: `Annulation de votre rendez-vous chez ${nomGarage}`,
    texte: [
      `Bonjour ${nomClient},`,
      '',
      'Votre rendez-vous a été annulé.',
      `Garage : ${nomGarage}`,
      `Prestation : ${prestation}`,
      `Date et heure : ${formaterDebut(debut)}`,
      pied(),
    ].join('\n'),
  };
}

module.exports = { gabaritConfirmation, gabaritAnnulation, formaterDebut };
