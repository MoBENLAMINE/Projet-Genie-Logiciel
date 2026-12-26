// Vercel détecte Express à partir de src/app.js (export par défaut via module.exports).
// Ce test vérifie que l'entrée exportée est bien une application Express utilisable comme fonction (req, res).
'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');

test("l'entrée Vercel (src/app.js) exporte une application Express", () => {
  assert.strictEqual(typeof app, 'function');
  assert.strictEqual(typeof app.handle, 'function');
  assert.strictEqual(app.length >= 2 || typeof app.listen === 'function', true);
});

test("l'entrée Vercel répond sans app.listen()", async () => {
  const http = require('node:http');
  const serveur = http.createServer(app);
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  try {
    const { port } = serveur.address();
    const reponse = await fetch(`http://127.0.0.1:${port}/garages?ville=Rabat`);
    assert.strictEqual(reponse.status, 200);
  } finally {
    await new Promise((r) => serveur.close(r));
  }
});
