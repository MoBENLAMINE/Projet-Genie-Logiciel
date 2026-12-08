// Connexion à la base PostgreSQL.
// L'adresse est lue dans la variable d'environnement DATABASE_URL (jamais écrite dans le code).
'use strict';

const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

module.exports = pool;
