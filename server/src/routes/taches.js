// Tâches déclenchées de l'extérieur (US17).
// Vercel n'exécute pas de tâche planifiée (node-cron ne peut pas tourner là-bas) : une tâche GitHub Actions
// appelle POST /taches/rappels chaque heure, avec le secret CRON_SECRET en en-tête Authorization: Bearer.
// Sans CRON_SECRET configuré, la route refuse toute demande.
'use strict';

const crypto = require('crypto');
const express = require('express');
const { envoyerRappelsDus } = require('../services/rappels');

const router = express.Router();

function jetonValide(entete) {
  const secret = process.env.CRON_SECRET;
  if (!secret || typeof entete !== 'string' || !entete.startsWith('Bearer ')) return false;
  const recu = Buffer.from(entete.slice('Bearer '.length));
  const attendu = Buffer.from(secret);
  return recu.length === attendu.length && crypto.timingSafeEqual(recu, attendu);
}

router.post('/rappels', async (req, res) => {
  if (!process.env.CRON_SECRET) {
    return res.status(503).json({ erreur: 'Tâche non configurée.' });
  }
  if (!jetonValide(req.get('Authorization'))) {
    return res.status(401).json({ erreur: 'Non autorisé.' });
  }
  try {
    const bilan = await envoyerRappelsDus();
    return res.json(bilan);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ erreur: 'Erreur interne.' });
  }
});

module.exports = router;
