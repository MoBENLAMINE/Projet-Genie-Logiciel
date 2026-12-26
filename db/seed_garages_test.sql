-- Données de test : 500 garages fictifs validés, chacun avec une prestation (US07 : T07.3, RNF6).
-- Données entièrement fictives (adresses et e-mails en .test) ; à ne jamais lancer en production.
-- Relançable : les garages de test précédents sont supprimés avant l'insertion.
-- Usage : psql -d garage_rabat -f db/seed_garages_test.sql  (après schema_garage.sql)

BEGIN;

DELETE FROM utilisateur WHERE email LIKE 'garage-test-%@example.test';

WITH villes AS (
    SELECT ARRAY['Rabat', 'Salé', 'Témara', 'Kénitra', 'Skhirat']::text[] AS liste
),
comptes AS (
    INSERT INTO utilisateur (nom, email, mot_de_passe, role)
    SELECT 'Garage test ' || n, 'garage-test-' || n || '@example.test', 'haché-factice', 'garage'
    FROM generate_series(1, 500) AS n
    RETURNING id, email
),
garages AS (
    INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, telephone, statut)
    SELECT c.id,
           'Garage test ' || substring(c.email FROM 'garage-test-([0-9]+)'),
           (substring(c.email FROM 'garage-test-([0-9]+)'))::text || ' rue des Essais',
           (SELECT liste[1 + (substring(c.email FROM 'garage-test-([0-9]+)')::int % 5)] FROM villes),
           '8h-18h',
           NULL,
           'valide'
    FROM comptes c
    RETURNING id, nom
)
INSERT INTO prestation (garage_id, type, duree_min, prix_mad)
SELECT g.id,
       (ARRAY['vidange', 'freins', 'diagnostic', 'revision'])[1 + (g.id % 4)],
       30 * (1 + (g.id % 4)),
       100 + 50 * (g.id % 7)
FROM garages g;

COMMIT;
