-- Index pour la recherche de garages (US07 : T07.2).
-- À appliquer après db/schema_garage.sql : psql -d garage_rabat -f db/index_recherche.sql
-- ix_garage_ville : la recherche filtre sur lower(ville), l'index porte sur la même expression.
-- ix_prestation_type : la recherche filtre sur le type de prestation puis joint sur garage_id.

CREATE INDEX IF NOT EXISTS ix_garage_ville ON garage (lower(ville));
CREATE INDEX IF NOT EXISTS ix_prestation_type ON prestation (type, garage_id);
