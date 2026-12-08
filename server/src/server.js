// Démarrage du serveur HTTP.
// Variables requises : DATABASE_URL, JWT_SECRET. Port facultatif : PORT (3000 par défaut).
'use strict';

const app = require('./app');

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Serveur démarré sur le port ${port}`);
});
