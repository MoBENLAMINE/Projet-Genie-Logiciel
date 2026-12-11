// Démarrage du serveur HTTP.
// Variables requises : DATABASE_URL, JWT_SECRET. Port facultatif : PORT (3000 par défaut).
'use strict';

const app = require('./app');

// T02.7 : le serveur refuse de démarrer sans secret de jeton, pour ne jamais signer avec une valeur par défaut.
const manquantes = ['DATABASE_URL', 'JWT_SECRET'].filter((v) => !process.env[v]);
if (manquantes.length > 0) {
  console.error(`Variables manquantes : ${manquantes.join(', ')}. Voir la section « Lancer en local » du README.`);
  process.exit(1);
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Serveur démarré sur le port ${port}`);
});
