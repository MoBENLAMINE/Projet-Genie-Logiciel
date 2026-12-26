// Le site statique est servi par l'API (même origine).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');

test('la racine renvoie la page du site Garabat', async () => {
  const serveur = app.listen(0);
  try {
    const { port } = serveur.address();
    const reponse = await fetch(`http://127.0.0.1:${port}/`);
    assert.strictEqual(reponse.status, 200);
    assert.match(await reponse.text(), /<html/i);
  } finally {
    serveur.close();
  }
});
