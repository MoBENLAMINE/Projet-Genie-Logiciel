const express = require('express');
const pool = require('../db');
const { verifierJeton, exigerRole } = require('../middleware/verifierJeton');
const { exigerProprietaireDuGarage } = require('../middleware/exigerProprietaireDuGarage');

const router = express.Router();

const CHAMPS_OBLIGATOIRES = ['nom', 'adresse', 'ville', 'horaires'];
const TELEPHONE_MAROC = /^(\+212|0)[5-7]\d{8}$/;

function validerProfil(corps) {
  const erreurs = [];
  for (const champ of CHAMPS_OBLIGATOIRES) {
    if (!corps[champ] || String(corps[champ]).trim() === '') {
      erreurs.push(`${champ} est obligatoire`);
    }
  }
  if (corps.telephone && !TELEPHONE_MAROC.test(corps.telephone)) {
    erreurs.push('telephone invalide');
  }
  return erreurs;
}

// T03.2 : PUT /garages/moi
// Crée le garage à la première sauvegarde (201), puis le modifie (200).
// Le garage est toujours lié à l'utilisateur du jeton, jamais à un id envoyé.
// Un profil sans téléphone est enregistré, avec le statut « en_attente ».
router.put('/moi', verifierJeton, exigerRole('garagiste'), async (req, res, next) => {
  try {
    const erreurs = validerProfil(req.body);
    if (erreurs.length > 0) {
      return res.status(400).json({ erreurs });
    }
    const { nom, adresse, ville, horaires, telephone } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, telephone, statut)
       VALUES ($1, $2, $3, $4, $5, $6, 'en_attente')
       ON CONFLICT (utilisateur_id) DO UPDATE
         SET nom = EXCLUDED.nom,
             adresse = EXCLUDED.adresse,
             ville = EXCLUDED.ville,
             horaires = EXCLUDED.horaires,
             telephone = EXCLUDED.telephone
       RETURNING id, nom, adresse, ville, horaires, telephone, statut, (xmax = 0) AS cree`,
      [req.utilisateur.id, nom, adresse, ville, horaires, telephone || null]
    );
    const { cree, ...garage } = rows[0];
    res.status(cree ? 201 : 200).json(garage);
  } catch (err) {
    next(err);
  }
});

// T03.3 : PUT /garages/:id, réservé au propriétaire du garage.
// Doit rester déclaré APRÈS /moi, sinon « moi » serait lu comme un id.
router.put(
  '/:id',
  verifierJeton,
  exigerRole('garagiste'),
  exigerProprietaireDuGarage,
  async (req, res, next) => {
    try {
      const erreurs = validerProfil(req.body);
      if (erreurs.length > 0) {
        return res.status(400).json({ erreurs });
      }
      const { nom, adresse, ville, horaires, telephone } = req.body;
      const { rows } = await pool.query(
        `UPDATE garage
            SET nom = $2, adresse = $3, ville = $4, horaires = $5, telephone = $6
          WHERE id = $1
      RETURNING id, nom, adresse, ville, horaires, telephone, statut`,
        [req.params.id, nom, adresse, ville, horaires, telephone || null]
      );
      res.json(rows[0]);
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
