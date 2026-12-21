// T03.3 : contrôler que le garage appartient à l'utilisateur du jeton
// Doit être placé APRÈS verifierJeton (qui remplit req.utilisateur).
// Jira : SCRUM-28

const pool = require('../db');

async function controleProprietaireGarage(req, res, next) {
  const idGarage = Number(req.params.id);

  if (!Number.isInteger(idGarage) || idGarage <= 0) {
    return res.status(400).json({ erreur: 'Identifiant de garage invalide' });
  }

  try {
    // Requête préparée : l'identifiant n'est jamais concaténé dans le SQL
    const resultat = await pool.query(
      'SELECT id, utilisateur_id, nom, adresse, ville, telephone, horaires FROM garage WHERE id = $1',
      [idGarage]
    );

    const garage = resultat.rows[0];
    if (!garage) {
      return res.status(404).json({ erreur: 'Garage introuvable' });
    }

    // Un garage qui n'est pas au nom de l'utilisateur connecté est refusé
    if (garage.utilisateur_id !== req.utilisateur.id) {
      return res.status(403).json({ erreur: 'Accès refusé : ce garage ne vous appartient pas' });
    }

    // On ne renvoie pas utilisateur_id au client
    const { utilisateur_id, ...garagePublic } = garage;
    req.garage = garagePublic;
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = controleProprietaireGarage;
