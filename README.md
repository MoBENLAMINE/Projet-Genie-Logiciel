# Réservation de garages mécaniques à Rabat : partie garagiste

Projet du cours de Génie Logiciel (EMI, 2ème année Génie MIS). Binôme : BENLAMINE Mohammed et BOUSHABA Zakariyae. Encadrante : Mme Asmae RETBI.

Ce dépôt contient la partie **garagiste** de l'application : gestion du profil, des prestations, des disponibilités et du planning, ainsi que la validation des garages par l'administrateur.

## Contenu

- `db/schema_garage.sql` : schéma PostgreSQL des tables `utilisateur`, `garage`, `prestation` et `creneau` (tâches T03.1, T04.1, T05.1).
- `docs/diagrammes/cas_utilisation_garage.puml` : diagramme de cas d'utilisation (UC5 et UC6).
- `docs/diagrammes/classes_garage.puml` : diagramme de classes de la partie garagiste.

## Sprint 1 (04/12 au 10/12)

Stories couvertes : US03 (profil du garage) et US04 (prestations). Les tâches Jira du sprint 1 sont suivies dans le projet SCRUM.

## Lancer les diagrammes

Les fichiers `.puml` se visualisent avec PlantUML (extension VS Code, ou https://www.plantuml.com/plantuml).

## Base de données

```bash
psql -d garage_rabat -f db/schema_garage.sql
```

## Note sur l'usage de l'IA

Usage de l'IA autorisé par Mme RETBI.
