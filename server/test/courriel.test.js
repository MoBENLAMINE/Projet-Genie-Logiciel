// Tests du service d'envoi des e-mails (US16 : T16.1). Aucun envoi réel : transport de test.
'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { envoyer, definirTransport } = require('../src/services/courriel');

test('envoyer transmet le destinataire, le sujet et le texte au transport', async () => {
  const appels = [];
  definirTransport({ sendMail: async (m) => { appels.push(m); return { messageId: 'x' }; } });
  await envoyer({ a: 'client@test.com', sujet: 'Confirmation', texte: 'Votre rendez-vous est confirmé.' });
  assert.equal(appels.length, 1);
  assert.equal(appels[0].to, 'client@test.com');
  assert.equal(appels[0].subject, 'Confirmation');
  assert.equal(appels[0].text, 'Votre rendez-vous est confirmé.');
});
