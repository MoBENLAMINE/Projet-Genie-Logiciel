// Sauvegarde quotidienne de la base avec pg_dump (T19.3) : 7 copies conservées, plus une vérification
// de restauration dans une base temporaire.
// Usage : node scripts/sauvegarde.js            (sauvegarde puis rotation)
//         node scripts/sauvegarde.js --verifier (restaure la dernière copie dans une base temporaire)
// Variables : DATABASE_URL (obligatoire), SAUVEGARDE_DIR (facultatif, dossier « sauvegardes » par défaut).
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const COPIES_CONSERVEES = 7;
const MOTIF = /^garage_rabat_\d{8}-\d{6}\.dump$/;

// Nom horodaté : garage_rabat_AAAAMMJJ-HHMMSS.dump (heure locale).
function nomSauvegarde(date = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const jour = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}`;
  const heure = `${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  return `garage_rabat_${jour}-${heure}.dump`;
}

// Fichiers de sauvegarde du dossier, du plus ancien au plus récent (le nom est horodaté).
function listerSauvegardes(dossier) {
  if (!fs.existsSync(dossier)) return [];
  return fs.readdirSync(dossier).filter((f) => MOTIF.test(f)).sort();
}

// Fichiers à supprimer pour ne garder que les `garder` plus récents.
function aSupprimer(fichiers, garder = COPIES_CONSERVEES) {
  const ordonnes = [...fichiers].sort();
  return ordonnes.slice(0, Math.max(0, ordonnes.length - garder));
}

function lancer(commande, args) {
  const res = spawnSync(commande, args, { encoding: 'utf8' });
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(`${commande} a échoué (code ${res.status}) : ${res.stderr.trim()}`);
  return res.stdout;
}

function sauvegarder(dossier, databaseUrl) {
  fs.mkdirSync(dossier, { recursive: true });
  const fichier = path.join(dossier, nomSauvegarde());
  // Le mot de passe passe par DATABASE_URL, jamais dans la ligne de commande affichée.
  lancer('pg_dump', ['--format=custom', `--file=${fichier}`, `--dbname=${databaseUrl}`]);
  for (const ancien of aSupprimer(listerSauvegardes(dossier))) {
    fs.unlinkSync(path.join(dossier, ancien));
  }
  return fichier;
}

// Restaure la dernière copie dans une base temporaire, compte les tables, puis supprime la base temporaire.
function verifierRestauration(dossier, databaseUrl) {
  const derniere = listerSauvegardes(dossier).at(-1);
  if (!derniere) throw new Error('Aucune sauvegarde à vérifier.');
  const base = 'garage_rabat_verif';
  const url = new URL(databaseUrl);
  url.pathname = `/${base}`;
  const adminUrl = new URL(databaseUrl);
  lancer('psql', [`--dbname=${adminUrl}`, '-c', `DROP DATABASE IF EXISTS ${base}`]);
  lancer('psql', [`--dbname=${adminUrl}`, '-c', `CREATE DATABASE ${base}`]);
  try {
    lancer('pg_restore', ['--no-owner', `--dbname=${url}`, path.join(dossier, derniere)]);
    const tables = lancer('psql', [`--dbname=${url}`, '-tAc', "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"]).trim();
    return { fichier: derniere, tables: Number(tables) };
  } finally {
    lancer('psql', [`--dbname=${adminUrl}`, '-c', `DROP DATABASE IF EXISTS ${base}`]);
  }
}

function principal() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL est absente.');
    process.exit(1);
  }
  const dossier = process.env.SAUVEGARDE_DIR || path.join(__dirname, '..', 'sauvegardes');
  if (process.argv.includes('--verifier')) {
    const r = verifierRestauration(dossier, databaseUrl);
    console.log(`Restauration vérifiée : ${r.fichier}, ${r.tables} tables.`);
    return;
  }
  const fichier = sauvegarder(dossier, databaseUrl);
  console.log(`Sauvegarde créée : ${path.basename(fichier)} (${COPIES_CONSERVEES} copies conservées).`);
}

if (require.main === module) {
  try {
    principal();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

module.exports = { nomSauvegarde, listerSauvegardes, aSupprimer, COPIES_CONSERVEES };
