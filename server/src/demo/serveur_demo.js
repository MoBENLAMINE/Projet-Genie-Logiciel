// Serveur de démonstration locale : sert le site (dossier web/) et relaie l'API sur un même port,
// pour que le navigateur n'ait qu'une seule adresse à ouvrir.
// Lancer depuis server/ : DATABASE_URL=... JWT_SECRET=... node src/demo/serveur_demo.js
// Variables facultatives : DEMO_PORT (8080), API_URL (http://127.0.0.1:3000), CARTO_API_KEY (fonds de carte).
// ATTENTION : la route /dev/connexion crée un compte client de démonstration sans mot de passe.
// Ce serveur est réservé au poste de développement, il ne doit jamais être exposé sur Internet.
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const pool = require('../db');

const PORT = Number(process.env.DEMO_PORT) || 8080;
const API = new URL(process.env.API_URL || 'http://127.0.0.1:3000');
const RACINE_WEB = path.join(__dirname, '..', '..', '..', 'web');
const ROUTES_API = ['/garages', '/prestations', '/creneaux', '/rendez-vous'];
const TYPES_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

if (!process.env.JWT_SECRET) {
  console.error('La variable JWT_SECRET est requise (la même que pour l’API).');
  process.exit(1);
}

// Compte client de démonstration, créé à la première connexion.
async function idCompteClientDemo() {
  const { rows } = await pool.query("SELECT id FROM utilisateur WHERE email = 'demo.client@garabat.test'");
  if (rows.length > 0) return rows[0].id;
  const { rows: nouveau } = await pool.query(
    `INSERT INTO utilisateur (nom, email, mot_de_passe, role)
     VALUES ('Client de démonstration', 'demo.client@garabat.test', 'sans-mot-de-passe', 'client') RETURNING id`
  );
  return nouveau[0].id;
}

async function connexionDemo(res) {
  const id = await idCompteClientDemo();
  const jeton = jwt.sign({ sub: id, role: 'client' }, process.env.JWT_SECRET, { expiresIn: '2h' });
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Set-Cookie': `jeton=${jeton}; Path=/; HttpOnly; SameSite=Lax; Max-Age=7200`,
  });
  res.end(JSON.stringify({ role: 'client' }));
}

// Relais vers l'API (même méthode, mêmes en-têtes et corps).
function relayer(req, res) {
  const amont = http.request({
    hostname: API.hostname,
    port: API.port,
    path: req.url,
    method: req.method,
    headers: { ...req.headers, host: API.host },
  }, (reponse) => {
    res.writeHead(reponse.statusCode, reponse.headers);
    reponse.pipe(res);
  });
  amont.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ erreur: `L'API ne répond pas sur ${API.origin}. Lancez-la d'abord.` }));
  });
  req.pipe(amont);
}

function servirFichier(req, res) {
  const chemin = decodeURIComponent(req.url.split('?')[0]);
  const fichier = path.join(RACINE_WEB, chemin === '/' ? 'index.html' : chemin);
  if (!fichier.startsWith(RACINE_WEB + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(fichier, (erreur, contenu) => {
    if (erreur) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Introuvable');
    }
    res.writeHead(200, { 'Content-Type': TYPES_MIME[path.extname(fichier)] || 'application/octet-stream' });
    return res.end(contenu);
  });
}

http.createServer((req, res) => {
  const chemin = req.url.split('?')[0];
  if (req.method === 'POST' && chemin === '/dev/connexion') {
    connexionDemo(res).catch((err) => {
      console.error(err);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ erreur: 'Connexion de démonstration impossible.' }));
    });
    return;
  }
  if (chemin === '/config.js') {
    // Clé de tuiles CARTO, lue depuis CARTO_API_KEY (jamais écrite dans le dépôt).
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    res.end(`window.GARABAT_CONFIG = ${JSON.stringify({ cartoKey: process.env.CARTO_API_KEY || '' })};`);
    return;
  }
  if (ROUTES_API.some((r) => chemin === r || chemin.startsWith(`${r}/`))) {
    relayer(req, res);
    return;
  }
  servirFichier(req, res);
}).listen(PORT, () => {
  console.log(`Garabat (démo) : http://localhost:${PORT}`);
});
