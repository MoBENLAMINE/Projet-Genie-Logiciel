// Démarrage du serveur HTTP.
// Variables requises : DATABASE_URL, JWT_SECRET (voir .env.example). Port facultatif : PORT (3000 par défaut).
'use strict';

const app = require('./app');
const { problemesDeConfiguration } = require('./config');

const problemes = problemesDeConfiguration();
if (problemes.length > 0) {
  // On n'affiche que les noms des variables, jamais leurs valeurs.
  console.error(`Configuration incomplète : ${problemes.join('; ')}.`);
  process.exit(1);
}

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Serveur démarré sur le port ${port}`);
});
