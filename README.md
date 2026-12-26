# Réservation de garages mécaniques à Rabat : partie garagiste

Projet du cours de Génie Logiciel (EMI, 2ème année Génie MIS). Binôme : BENLAMINE Mohammed et BOUSHABA Zakariyae. Encadrante : Mme Asmae RETBI.

Ce dépôt contient la partie **garagiste** de l'application : gestion du profil, des prestations, des disponibilités et du planning, ainsi que la validation des garages par l'administrateur.

## Contenu

- `db/schema_garage.sql` : schéma PostgreSQL des tables `utilisateur`, `garage`, `prestation` et `creneau` (tâches T03.1, T04.1, T05.1).
- `docs/diagrammes/cas_utilisation_garage.puml` : diagramme de cas d'utilisation (UC5 et UC6).
- `docs/diagrammes/classes_garage.puml` : diagramme de classes de la partie garagiste.

## Sprint 1 (04/12 au 10/12)

Stories couvertes : US03 (profil du garage) et US04 (prestations). Les tâches Jira du sprint 1 sont suivies dans le projet SCRUM.

## Lancer en local (gratuit, sans limite de durée)

Prérequis : Node.js 20 ou plus, PostgreSQL 14 ou plus.

```bash
# 1. Créer la base et appliquer le schéma (tables utilisateur, garage, prestation, créneau, rendez_vous)
createdb garage_rabat
psql -d garage_rabat -v ON_ERROR_STOP=1 -f db/schema_garage.sql

# 2. Installer les dépendances et lancer le serveur
cd server
npm ci
export DATABASE_URL=postgres://localhost:5432/garage_rabat
export JWT_SECRET=$(openssl rand -hex 32)
npm start

# 3. Lancer les tests (sur la même base)
npm test
```

Le serveur refuse de démarrer si `DATABASE_URL` ou `JWT_SECRET` manque. Le cookie `Secure` n'est actif qu'en production (HTTPS) ; en local, le cookie est envoyé en HTTP.

## Lancer les diagrammes

Les fichiers `.puml` se visualisent avec PlantUML (extension VS Code, ou https://www.plantuml.com/plantuml).

## Base de données

```bash
psql -d garage_rabat -f db/schema_garage.sql
```

## Note sur l'usage de l'IA

Usage de l'IA autorisé par Mme RETBI.

## Site web

Le dossier `web/` contient le site Garabat, d'après la maquette Figma « Garabat - Maquette 2027 » : accueil, recherche, réservation, mes rendez-vous, connexion, inscription et espace garagiste. Il est en HTML, CSS et JavaScript, sans étape de construction, et l'API le sert elle-même :

```bash
cd server
npm start                           # site et API sur http://localhost:3000
```

Pour avoir des garages à afficher (données fictives, jamais sur une base de production) :

```bash
psql -d garage_rabat -f db/rendez_vous.sql
psql -d garage_rabat -f db/donnees_demo_rabat.sql
```

| Fichier | Rôle |
|---|---|
| `commun.js` | Appels à l'API, dates, éléments partagés (plaque, boutons, champs) |
| `carte.js` | Carte des garages |
| `client.js` | Accueil, recherche, réservation, confirmation, mes rendez-vous |
| `compte.js` | Connexion, inscription, compte |
| `garage.js` | Profil, prestations et planning du garagiste |
| `app.js` | En-tête et routage |

La carte utilise MapLibre GL et les tuiles [OpenFreeMap](https://openfreemap.org), sans clé ni inscription. Les adresses sont placées avec Nominatim (OpenStreetMap). La mention des sources sur la carte est obligatoire.

Licences des ressources incluses : polices Gabarito et Hanken Grotesk (OFL), icônes Lucide (ISC), MapLibre GL (BSD-3).
