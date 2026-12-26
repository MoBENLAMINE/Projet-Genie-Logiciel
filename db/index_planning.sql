-- T13.2 : index sur la date de début des créneaux, pour le planning du garage (GET /planning).
CREATE INDEX IF NOT EXISTS ix_creneau_debut ON creneau (debut);
