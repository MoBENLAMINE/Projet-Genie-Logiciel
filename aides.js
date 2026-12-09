const jwt = require('jsonwebtoken');
const pool = require('../src/db');

async function creerUtilisateur(email, role = 'client', motDePasseHache = 'non-utilise') {
  const { rows } = await pool.query(
    'INSERT INTO utilisateur (email, mot_de_passe_hache, role) VALUES ($1, $2, $3) RETURNING id',
    [email, motDePasseHache, role]
  );
  return rows[0].id;
}

function jetonPour(id, role) {
  return jwt.sign({ id, role }, process.env.SECRET_JETON, { expiresIn: '2h' });
}

async function viderTables() {
  await pool.query('TRUNCATE garage, utilisateur RESTART IDENTITY CASCADE');
}

module.exports = { creerUtilisateur, jetonPour, viderTables };
