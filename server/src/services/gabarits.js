// Gabarits des e-mails de rendez-vous (US16 : T16.2) : confirmation et annulation.
// Ce module ne fait que construire le sujet et le texte ; l'envoi reste dans services/courriel.js.
'use strict';

const { RESERVATION_MIN_HEURES } = require('./reservation');

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

// 'AAAA-MM-JJTHH:MM' -> 'mardi 29 décembre 2026 à 14:00' (calcul en UTC : aucun décalage de fuseau)
function formaterDebut(debutIso) {
  const [date, heure] = String(debutIso).split('T');
  const [annee, mois, jour] = date.split('-').map(Number);
  const nomJour = JOURS[new Date(Date.UTC(annee, mois - 1, jour)).getUTCDay()];
  const quantieme = jour === 1 ? '1er' : String(jour);
  return `${nomJour} ${quantieme} ${MOIS[mois - 1]} ${annee} à ${heure}`;
}

function pied() {
  return [
    '',
    `Pour toute annulation ou tout changement, il faut agir au moins ${RESERVATION_MIN_HEURES} heures avant le rendez-vous.`,
    '',
    'Garabat',
  ].join('\n');
}

function gabaritConfirmation({ nomClient, nomGarage, prestation, debut }) {
  return {
    sujet: `Demande de rendez-vous enregistrée chez ${nomGarage}`,
    texte: [
      `Bonjour ${nomClient},`,
      '',
      'Votre demande de rendez-vous a bien été enregistrée. Le garage doit encore la confirmer.',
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

// Envoyé quand le garage accepte la demande : c'est la confirmation effective.
function gabaritRendezVousConfirme({ nomClient, nomGarage, prestation, debut }) {
  return {
    sujet: `Votre rendez-vous est confirmé chez ${nomGarage}`,
    texte: [
      `Bonjour ${nomClient},`,
      '',
      `${nomGarage} a confirmé votre rendez-vous.`,
      `Garage : ${nomGarage}`,
      `Prestation : ${prestation}`,
      `Date et heure : ${formaterDebut(debut)}`,
      pied(),
    ].join('\n'),
  };
}

// Rappel envoyé environ 24 h avant le rendez-vous (US17), seulement pour un rendez-vous confirmé.
function gabaritRappel({ nomClient, nomGarage, prestation, debut }) {
  return {
    sujet: `Rappel : rendez-vous demain chez ${nomGarage}`,
    texte: [
      `Bonjour ${nomClient},`,
      '',
      `Ceci est un rappel : vous avez rendez-vous demain chez ${nomGarage}.`,
      `Garage : ${nomGarage}`,
      `Prestation : ${prestation}`,
      `Date et heure : ${formaterDebut(debut)}`,
      pied(),
    ].join('\n'),
  };
}

module.exports = { gabaritConfirmation, gabaritAnnulation, gabaritRendezVousConfirme, gabaritRappel, formaterDebut };
