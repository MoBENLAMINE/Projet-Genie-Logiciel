#!/usr/bin/env bash
# Sauvegarde de la base PostgreSQL (pg_dump), au format compressé.
# Variable requise : DATABASE_URL (jamais écrite dans ce fichier).
# Usage : DATABASE_URL=... ./scripts/sauvegarde.sh [dossier_de_sortie]
set -euo pipefail
: "${DATABASE_URL:?DATABASE_URL doit être défini}"
dossier="${1:-./sauvegardes}"
mkdir -p "$dossier"
horodatage="$(date +%Y%m%d-%H%M%S)"
fichier="$dossier/garage-$horodatage.dump"
pg_dump --format=custom --no-owner --file="$fichier" "$DATABASE_URL"
echo "Sauvegarde écrite : $fichier"
