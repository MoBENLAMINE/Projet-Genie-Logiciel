-- Schéma de la partie garagiste : garage, prestation, créneau
-- Projet : Réservation de garages mécaniques à Rabat (Génie Logiciel, EMI)
-- Tâches Jira couvertes : T03.1 (table garage), T04.1 (table prestation), T05.1 (table créneau)
-- Les tables utilisateur et rendez_vous sont décrites dans le modèle complet.

CREATE TABLE IF NOT EXISTS utilisateur (
    id            SERIAL PRIMARY KEY,
    nom           VARCHAR(120) NOT NULL,
    email         VARCHAR(255) NOT NULL,
    mot_de_passe  VARCHAR(255) NOT NULL,            -- haché (argon2id), jamais en clair
    role          VARCHAR(20)  NOT NULL,
    CONSTRAINT ck_utilisateur_role CHECK (role IN ('client', 'garage', 'administrateur'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_utilisateur_email ON utilisateur (lower(email));

-- T03.1 : une seule fiche garage par compte garagiste
CREATE TABLE IF NOT EXISTS garage (
    id          SERIAL PRIMARY KEY,
    utilisateur_id INTEGER NOT NULL UNIQUE REFERENCES utilisateur (id) ON DELETE CASCADE,
    nom         VARCHAR(150) NOT NULL,
    adresse     VARCHAR(255) NOT NULL,
    ville       VARCHAR(100) NOT NULL,
    horaires    VARCHAR(255) NOT NULL,              -- obligatoire (BF2)
    telephone   VARCHAR(30),                        -- facultatif (BF2)
    statut      VARCHAR(20)  NOT NULL DEFAULT 'en_attente',
    CONSTRAINT ck_garage_statut CHECK (statut IN ('en_attente', 'valide', 'refuse'))
);

-- T04.1 : prestations du garage, avec contraintes sur le type, la durée et le prix (BF3)
CREATE TABLE IF NOT EXISTS prestation (
    id          SERIAL PRIMARY KEY,
    garage_id   INTEGER NOT NULL REFERENCES garage (id) ON DELETE CASCADE,
    type        VARCHAR(20) NOT NULL,
    duree_min   INTEGER NOT NULL,
    prix_mad    NUMERIC(10,2) NOT NULL,
    CONSTRAINT ck_prestation_type  CHECK (type IN ('vidange', 'freins', 'diagnostic', 'revision')),
    CONSTRAINT ck_prestation_duree CHECK (duree_min > 0 AND duree_min % 30 = 0),
    CONSTRAINT ck_prestation_prix  CHECK (prix_mad >= 0)
);

-- T04.4 : rendez-vous liés à une prestation (table minimale, nécessaire pour refuser la suppression
-- d'une prestation qui a un rendez-vous à venir). Le modèle complet du Sprint 2 pourra l'enrichir.
CREATE TABLE IF NOT EXISTS rendez_vous (
    id            SERIAL PRIMARY KEY,
    prestation_id INTEGER NOT NULL REFERENCES prestation (id),
    debut         TIMESTAMP NOT NULL,
    statut        VARCHAR(20) NOT NULL DEFAULT 'a_venir',
    CONSTRAINT ck_rendez_vous_statut CHECK (statut IN ('a_venir', 'annule', 'termine'))
);

-- T05.1 : créneaux de 30 minutes par garage (contraintes statut et rendez-vous, unicité du début)
CREATE TABLE IF NOT EXISTS creneau (
    id          SERIAL PRIMARY KEY,
    garage_id   INTEGER NOT NULL REFERENCES garage (id) ON DELETE CASCADE,
    debut       TIMESTAMP NOT NULL,
    statut      VARCHAR(20) NOT NULL DEFAULT 'libre',
    rendez_vous_id INTEGER,                         -- rempli quand le créneau est réservé
    CONSTRAINT ck_creneau_statut CHECK (statut IN ('libre', 'reserve', 'bloque')),
    CONSTRAINT ck_creneau_rdv    CHECK ((statut = 'reserve') = (rendez_vous_id IS NOT NULL)),
    CONSTRAINT uq_creneau_garage_debut UNIQUE (garage_id, debut)
);

-- T05.3 : index partiel pour la recherche des créneaux libres
CREATE INDEX IF NOT EXISTS ix_creneau_libre ON creneau (garage_id, debut) WHERE statut = 'libre';
