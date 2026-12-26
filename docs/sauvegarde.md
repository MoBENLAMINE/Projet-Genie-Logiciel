# Sauvegarde automatique de la base Garabat (SCRUM-136)

## Fonctionnement
- Le workflow `.github/workflows/sauvegarde.yml` tourne chaque jour à 02h00 UTC (03h00 à Rabat) et peut être lancé à la main (`workflow_dispatch`).
- Il exécute `server/scripts/sauvegarde.sh`, qui fait un `pg_dump` au format compressé, puis vérifie le fichier avec `pg_restore --list`.
- Le dépôt est **public** : le fichier est donc chiffré (AES-256, phrase `BACKUP_PASSPHRASE`) avant d'être conservé 30 jours comme artefact GitHub. Sans la phrase, le fichier est illisible.

## Mise en place (une fois)
1. Dans GitHub : Settings > Secrets and variables > Actions > New repository secret.
2. Nom : `DATABASE_URL`. Valeur : la chaîne de connexion Neon de production. Elle n'est jamais écrite dans le dépôt ni dans le chat.
3. Nom : `BACKUP_PASSPHRASE`. Valeur : une phrase longue choisie par Med, gardée aussi dans un gestionnaire de mots de passe. Sans elle, la sauvegarde ne peut pas être restaurée.
4. Fusionner la PR #35 dans `main` (GitHub n'exécute la sauvegarde planifiée et le lancement manuel que depuis la branche par défaut).
5. Onglet Actions > « Sauvegarde quotidienne de la base » > Run workflow, puis vérifier que l'exécution est verte.

## Restauration
```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in garage-AAAAMMJJ-HHMMSS.dump.enc -out garage.dump -pass env:BACKUP_PASSPHRASE
pg_restore --clean --no-owner --dbname "$DATABASE_URL" garage.dump
```
À utiliser seulement sur une base de test, ou après avoir vérifié la cible.
