// Application Express : routes de la partie garagiste.
'use strict';

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { router: garagesRouter } = require('./routes/garages');
const prestationsRouter = require('./routes/prestations');
const creneauxRouter = require('./routes/creneaux');
const rendezVousRouter = require('./routes/rendezvous');
const { creerAuth } = require('./routes/auth');
const sessionRouter = require('./routes/session');
const adminRouter = require('./routes/admin');
const tachesRouter = require('./routes/taches');

const app = express();
// Derrière le proxy de Render, l'adresse réelle du client vient de X-Forwarded-For (limitation des tentatives).
app.set('trust proxy', 1);
app.use(express.json());
app.use(cookieParser());

// Site Garabat (HTML/CSS/JS sans build) servi par la même origine que l'API.
app.use(express.static(path.join(__dirname, '..', '..', 'web')));

app.use('/auth', creerAuth());
app.use('/auth', sessionRouter);

app.use('/garages', garagesRouter);
app.use('/prestations', prestationsRouter);
app.use('/creneaux', creneauxRouter);
app.use('/rendez-vous', rendezVousRouter);
app.use('/admin', adminRouter);
app.use('/taches', tachesRouter);

// Gestion d'erreur générique : on ne renvoie jamais le détail technique au client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ erreur: 'Erreur interne.' });
});

module.exports = app;
