// Application Express : routes de la partie garagiste.
'use strict';

const express = require('express');
const cookieParser = require('cookie-parser');
const { router: garagesRouter } = require('./routes/garages');
const prestationsRouter = require('./routes/prestations');
const { creerAuth } = require('./routes/auth');

const app = express();
app.use(express.json());
app.use(cookieParser());

app.use('/auth', creerAuth());
app.use('/garages', garagesRouter);
app.use('/prestations', prestationsRouter);

// Gestion d'erreur générique : on ne renvoie jamais le détail technique au client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erreur: 'Erreur interne.' });
});

module.exports = app;
