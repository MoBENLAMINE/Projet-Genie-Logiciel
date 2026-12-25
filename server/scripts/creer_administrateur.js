// Crée (ou rappelle) le compte administrateur, à lancer une seule fois à la main.
// Le mot de passe n'est jamais écrit dans le dépôt : il est lu dans la variable ADMIN_MOT_DE_PASSE.
// Exemple : ADMIN_EMAIL=... ADMIN_MOT_DE_PASSE=... DATABASE_URL=... node scripts/creer_administrateur.js
'use strict';

const argon2 = require('argon2');
const pool = require('../src/db');

async function principal() {
  const email = (process.env.ADMIN_EMAIL || '').trim();
  const motDePasse = process.env.ADMIN_MOT_DE_PASSE || '';
  const nom = (process.env.ADMIN_NOM || 'Administrateur Garabat').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ADMIN_EMAIL manquant ou invalide.');
  if (motDePasse.length < 12) throw new Error('ADMIN_MOT_DE_PASSE doit contenir au moins 12 caractères.');
  const hache = await argon2.hash(motDePasse, { type: argon2.argon2id });
  const { rows } = await pool.query(
    `INSERT INTO utilisateur (nom, email, mot_de_passe, role)
     VALUES ($1, $2, $3, 'administrateur')
     ON CONFLICT ((lower(email))) DO NOTHING
     RETURNING id, email, role`,
    [nom, email, hache]
  );
  if (rows.length === 0) {
    console.log('Un compte existe déjà avec cette adresse : rien n’a été modifié.');
  } else {
    console.log(`Compte administrateur créé : id ${rows[0].id}, ${rows[0].email}.`);
  }
}

principal()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
