// Service d'envoi des e-mails (US16 : T16.1), avec Nodemailer en SMTP.
// Configuration par variables d'environnement : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
// Sans SMTP_HOST (développement, tests), le message est seulement construit, jamais envoyé.
'use strict';

const nodemailer = require('nodemailer');

function creerTransport() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: false,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return nodemailer.createTransport({ jsonTransport: true });
}

let transport = null;

// Permet aux tests d'injecter un transport factice.
function definirTransport(t) {
  transport = t;
}

async function envoyer({ a, sujet, texte }) {
  if (!transport) transport = creerTransport();
  const message = {
    from: process.env.SMTP_FROM || 'Garage Rabat <ne-pas-repondre@garagerabat.local>',
    to: a,
    subject: sujet,
    text: texte,
  };
  return transport.sendMail(message);
}

module.exports = { envoyer, definirTransport };
