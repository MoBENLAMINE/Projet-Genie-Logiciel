# Sauvegarde automatique de la base Garabat (SCRUM-136)

## Fonctionnement
- Le workflow `.github/workflows/sauvegarde.yml` tourne chaque jour à 02h00 UTC (03h00 à Rabat) et peut être lancé à la main (`workflow_dispatch`).
- Il exécute `server/scripts/sauvegarde.sh`, qui fait un `pg_dump` au format compressé, puis vérifie le fichier avec `pg_restore --list`.
- Le fichier `.dump` est conservé 30 jours comme artefact GitHub (onglet Actions > exécution > Artifacts).

## Mise en place (une fois)
1. Dans GitHub : Settings > Secrets and variables > Actions > New repository secret.
2. Nom : `DATABASE_URL`. Valeur : la chaîne de connexion Neon de production. Elle n'est jamais écrite dans le dépôt ni dans le chat.

## Restauration
```
pg_restore --clean --no-owner --dbname "$DATABASE_URL" garage-AAAAMMJJ-HHMMSS.dump
```
À utiliser seulement sur une base de test, ou après avoir vérifié la cible.
