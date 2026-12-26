-- Table des rendez-vous (US09 : T09.1) et lien avec les créneaux (T10.1, T11.1).
-- Lien : un créneau réservé pointe vers son rendez-vous ; ck_creneau_rdv (schema_garage.sql) impose
-- qu'un créneau « reserve » ait un rendez_vous_id, et inversement.
-- Script relançable : on peut l'appliquer plusieurs fois sans erreur.

CREATE TABLE IF NOT EXISTS rendez_vous (
    id              SERIAL PRIMARY KEY,
    client_id       INTEGER NOT NULL REFERENCES utilisateur (id) ON DELETE CASCADE,
    garage_id       INTEGER NOT NULL REFERENCES garage (id) ON DELETE CASCADE,
    prestation_id   INTEGER NOT NULL REFERENCES prestation (id) ON DELETE CASCADE,
    debut           TIMESTAMP NOT NULL,              -- premier créneau du rendez-vous
    etat            VARCHAR(20) NOT NULL DEFAULT 'a_confirmer',
    cree_le         TIMESTAMP NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
    CONSTRAINT ck_rendez_vous_etat CHECK (etat IN ('a_confirmer', 'confirme', 'annule', 'termine'))
);
CREATE INDEX IF NOT EXISTS ix_rendez_vous_client ON rendez_vous (client_id, debut);
CREATE INDEX IF NOT EXISTS ix_rendez_vous_garage ON rendez_vous (garage_id, debut);

-- Pas de clé étrangère creneau.rendez_vous_id -> rendez_vous : les tests de recherche (US07) écrivent
-- des identifiants fictifs. L'intégrité est assurée par les routes (transactions) et ck_creneau_rdv.
