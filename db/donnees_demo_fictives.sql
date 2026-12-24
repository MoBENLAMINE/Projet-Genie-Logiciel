-- Données de démonstration FICTIVES : 4 garages, leurs prestations et des créneaux libres pour les 5 prochains jours.
-- Adresses, noms et e-mails inventés (domaine .test). Aucun compte réel, aucun mot de passe utilisable.
-- Relançable : les garages de démo précédents sont supprimés avant l'insertion.
-- Usage : psql "$DATABASE_URL" -f db/donnees_demo_fictives.sql   (après les scripts du schéma)

BEGIN;

DELETE FROM utilisateur WHERE email LIKE 'garage-demo-%@example.test';

WITH comptes AS (
    INSERT INTO utilisateur (nom, email, mot_de_passe, role)
    VALUES
        ('Garage Démo Atlas', 'garage-demo-1@example.test', 'haché-factice', 'garage'),
        ('Garage Démo Bouregreg', 'garage-demo-2@example.test', 'haché-factice', 'garage'),
        ('Garage Démo Hassan', 'garage-demo-3@example.test', 'haché-factice', 'garage'),
        ('Garage Démo Océan', 'garage-demo-4@example.test', 'haché-factice', 'garage')
    RETURNING id, nom
),
garages AS (
    INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, telephone, statut)
    SELECT c.id, c.nom, v.adresse, v.ville, '8h-18h', NULL, 'valide'
    FROM comptes c
    JOIN (VALUES
        ('Garage Démo Atlas', '1 rue Fictive', 'Rabat'),
        ('Garage Démo Bouregreg', '2 avenue Imaginaire', 'Salé'),
        ('Garage Démo Hassan', '3 boulevard Exemple', 'Témara'),
        ('Garage Démo Océan', '4 place Test', 'Kénitra')
    ) AS v(nom, adresse, ville) ON v.nom = c.nom
    RETURNING id
),
prestations AS (
    INSERT INTO prestation (garage_id, type, duree_min, prix_mad)
    SELECT g.id, t.type, t.duree, t.prix
    FROM garages g
    CROSS JOIN (VALUES
        ('vidange', 60, 350::numeric),
        ('freins', 90, 600::numeric),
        ('diagnostic', 30, 200::numeric),
        ('revision', 120, 900::numeric)
    ) AS t(type, duree, prix)
    RETURNING garage_id
)
INSERT INTO creneau (garage_id, debut, statut)
SELECT g.id, (CURRENT_DATE + j) + INTERVAL '9 hours' + m.minutes * INTERVAL '1 minute', 'libre'
FROM garages g
CROSS JOIN generate_series(1, 5) AS j
-- créneaux de 30 minutes : 9h00 à 10h30 (+ 90 min = 10h30), puis 14h00 à 15h30
CROSS JOIN (VALUES (0), (30), (60), (90), (300), (330), (360), (390)) AS m(minutes);

COMMIT;
