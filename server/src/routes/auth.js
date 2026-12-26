// Authentification (US01 : T01.2, T01.3, T01.4 ; US02 : T02.1, T02.3, T02.4).
// Mots de passe hachés avec argon2id (jamais stockés en clair). Jeton JWT signé de 2 heures, dans le cookie « jeton ».
'use strict';

const express = require('express');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const pool = require('../db');

const ROLES_INSCRIPTION = ['client', 'garage'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUREE_JETON_MS = 2 * 60 * 60 * 1000;

// T01.2 : validation de l'e-mail et du mot de passe (au moins 8 caractères).
function valider(corps) {
  if (typeof corps.email !== 'string' || !EMAIL.test(corps.email.trim())) {
    return 'Adresse e-mail invalide.';
  }
  if (typeof corps.mot_de_passe !== 'string' || corps.mot_de_passe.length < 8) {
    return 'Le mot de passe doit contenir au moins 8 caractères.';
  }
  if (typeof corps.nom !== 'string' || corps.nom.trim() === '') {
    return 'Le nom est obligatoire.';
  }
  const role = corps.role === undefined ? 'client' : corps.role;
  if (!ROLES_INSCRIPTION.includes(role)) {
    return 'Rôle inconnu. Valeurs possibles : client, garage.';
  }
  return null;
}

const optionsCookie = {
  httpOnly: true,
  sameSite: 'strict',
  // T02.7 : le cookie n'est envoyé qu'en HTTPS dès que l'application tourne en production.
  secure: process.env.NODE_ENV === 'production',
};

// limite : nombre de tentatives de connexion par fenêtre de 10 minutes (10 par défaut, T02.3).
function creerAuth({ limite = 10 } = {}) {
  const router = express.Router();

  const limiteConnexion = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: limite,
    standardHeaders: true,
    legacyHeaders: false,
    message: { erreur: 'Trop de tentatives. Réessayez dans 10 minutes.' },
  });

  // T01.2 : POST /auth/inscription. T01.3 : hachage argon2id. T01.4 : e-mail déjà utilisé -> 409.
  router.post('/inscription', async (req, res, next) => {
    const corps = req.body || {};
    const erreur = valider(corps);
    if (erreur) return res.status(400).json({ erreur });
    try {
      const hache = await argon2.hash(corps.mot_de_passe, { type: argon2.argon2id });
      const { rows } = await pool.query(
        `INSERT INTO utilisateur (nom, email, mot_de_passe, role)
         VALUES ($1, $2, $3, $4) RETURNING id, nom, email, role`,
        [corps.nom.trim(), corps.email.trim(), hache, corps.role || 'client']
      );
      return res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({ erreur: 'Un compte existe déjà avec cette adresse e-mail.' });
      }
      return next(err);
    }
  });

  // T02.1 : POST /auth/connexion (vérification argon2, jeton de 2 heures). T02.3 : limitation des tentatives.
  router.post('/connexion', limiteConnexion, async (req, res, next) => {
    const corps = req.body || {};
    if (typeof corps.email !== 'string' || typeof corps.mot_de_passe !== 'string') {
      return res.status(400).json({ erreur: 'E-mail et mot de passe requis.' });
    }
    try {
      const { rows } = await pool.query(
        'SELECT id, role, mot_de_passe FROM utilisateur WHERE lower(email) = lower($1)',
        [corps.email.trim()]
      );
      const compte = rows[0];
      const valide = compte && (await argon2.verify(compte.mot_de_passe, corps.mot_de_passe));
      if (!valide) {
        return res.status(401).json({ erreur: 'Identifiants incorrects.' });
      }
      const jeton = jwt.sign({ sub: compte.id, role: compte.role }, process.env.JWT_SECRET, { expiresIn: '2h' });
      res.cookie('jeton', jeton, { ...optionsCookie, maxAge: DUREE_JETON_MS });
      return res.json({ id: compte.id, role: compte.role });
    } catch (err) {
      return next(err);
    }
  });

  // Connexion de l'administrateur : même vérification que /connexion, mais un compte qui n'est pas
  // administrateur est refusé (403) et ne reçoit aucun jeton. Le rôle administrateur n'est jamais donné à l'inscription.
  router.post('/connexion-administrateur', limiteConnexion, async (req, res, next) => {
    const corps = req.body || {};
    if (typeof corps.email !== 'string' || typeof corps.mot_de_passe !== 'string') {
      return res.status(400).json({ erreur: 'E-mail et mot de passe requis.' });
    }
    try {
      const { rows } = await pool.query(
        'SELECT id, role, mot_de_passe FROM utilisateur WHERE lower(email) = lower($1)',
        [corps.email.trim()]
      );
      const compte = rows[0];
      const valide = compte && (await argon2.verify(compte.mot_de_passe, corps.mot_de_passe));
      if (!valide) {
        return res.status(401).json({ erreur: 'Identifiants incorrects.' });
      }
      if (compte.role !== 'administrateur') {
        return res.status(403).json({ erreur: 'Ce compte n’est pas un compte administrateur.' });
      }
      const jeton = jwt.sign({ sub: compte.id, role: compte.role }, process.env.JWT_SECRET, { expiresIn: '2h' });
      res.cookie('jeton', jeton, { ...optionsCookie, maxAge: DUREE_JETON_MS });
      return res.json({ id: compte.id, role: compte.role });
    } catch (err) {
      return next(err);
    }
  });

  // T02.4 : POST /auth/deconnexion efface le cookie.
  router.post('/deconnexion', (req, res) => {
    res.clearCookie('jeton', optionsCookie);
    return res.status(204).end();
  });

  return router;
}

module.exports = { creerAuth };
