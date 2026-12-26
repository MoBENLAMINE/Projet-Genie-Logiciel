-- Données de démonstration FICTIVES : 6 garages à Rabat, comme sur la maquette 2027, avec leurs prestations
-- et des créneaux du lundi au samedi pendant 4 semaines (pause de 12h30 à 14h00, quelques créneaux bloqués).
-- Les noms des garages sont inventés ; les rues existent, pour que la carte puisse les placer.
-- Aucun compte réel, aucun mot de passe utilisable. À ne pas appliquer sur une base de production.
-- Relançable : les garages de cette démo sont supprimés avant l'insertion, avec leurs rendez-vous.
-- Usage : psql "$DATABASE_URL" -f db/donnees_demo_rabat.sql   (après les scripts du schéma)

BEGIN;

DELETE FROM utilisateur WHERE email LIKE 'garage-rabat-%@example.test';

CREATE TEMP TABLE demo (n int, nom text, adresse text, horaires text) ON COMMIT DROP;
INSERT INTO demo VALUES
    (1, 'Garage Atlas Agdal', 'Avenue de France, Agdal', 'lundi au samedi, 8h30 à 18h'),
    (2, 'Auto Souissi', 'Avenue Mohammed VI, Souissi', 'lundi au samedi, 8h30 à 18h'),
    (3, 'Mécanique Hassan', 'Avenue Hassan II, Hassan', 'lundi au samedi, 8h30 à 18h'),
    (4, 'Riad Freins', 'Avenue Annakhil, Hay Riad', 'lundi au samedi, 8h30 à 18h'),
    (5, 'Garage de l''Océan', 'Avenue Abdelkrim Al Khattabi, Océan', 'lundi au samedi, 8h30 à 18h'),
    (6, 'Akkari Auto', 'Avenue Al Kifah, Akkari', 'lundi au samedi, 8h30 à 18h');

INSERT INTO utilisateur (nom, email, mot_de_passe, role)
SELECT nom, 'garage-rabat-' || n || '@example.test', 'haché-factice', 'garage' FROM demo ORDER BY n;

INSERT INTO garage (utilisateur_id, nom, adresse, ville, horaires, telephone, statut)
SELECT u.id, d.nom, d.adresse, 'Rabat', d.horaires, NULL, 'valide'
FROM demo d JOIN utilisateur u ON u.email = 'garage-rabat-' || d.n || '@example.test'
ORDER BY d.n;

INSERT INTO prestation (garage_id, type, duree_min, prix_mad)
SELECT g.id, t.type, t.duree, t.prix
FROM (VALUES
    (1, 'vidange', 60, 350), (1, 'freins', 90, 600), (1, 'diagnostic', 30, 150), (1, 'revision', 120, 900),
    (2, 'vidange', 60, 380), (2, 'freins', 90, 640), (2, 'revision', 120, 950),
    (3, 'vidange', 60, 320), (3, 'diagnostic', 30, 150),
    (4, 'vidange', 60, 360), (4, 'freins', 90, 580),
    (5, 'vidange', 60, 340), (5, 'diagnostic', 30, 180), (5, 'revision', 120, 920),
    (6, 'vidange', 60, 390), (6, 'freins', 90, 620)
) AS t(n, type, duree, prix)
JOIN utilisateur u ON u.email = 'garage-rabat-' || t.n || '@example.test'
JOIN garage g ON g.utilisateur_id = u.id
ORDER BY t.n;

-- Un créneau sur cinq environ est bloqué, de façon fixe, pour montrer des heures indisponibles.
INSERT INTO creneau (garage_id, debut, statut)
SELECT g.id, s.debut,
       CASE WHEN (extract(day FROM s.debut)::int * 7 + extract(hour FROM s.debut)::int * 3 + g.id * 5) % 5 = 0
            THEN 'bloque' ELSE 'libre' END
FROM garage g
JOIN utilisateur u ON u.id = g.utilisateur_id AND u.email LIKE 'garage-rabat-%@example.test'
CROSS JOIN generate_series(CURRENT_DATE + interval '8 hours 30 minutes', CURRENT_DATE + interval '28 days', interval '30 minutes') AS s(debut)
WHERE extract(isodow FROM s.debut) <= 6
  AND s.debut::time >= '08:30' AND s.debut::time < '18:00'
  AND NOT (s.debut::time >= '12:30' AND s.debut::time < '14:00');

COMMIT;
