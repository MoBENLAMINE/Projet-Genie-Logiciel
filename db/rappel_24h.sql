-- Rappel par e-mail 24 h avant le rendez-vous (US17).
-- rappel_envoye_le est rempli au moment où le rappel est réclamé : un même rendez-vous ne reçoit jamais deux rappels.
-- Script relançable : on peut l'appliquer plusieurs fois sans erreur.

ALTER TABLE rendez_vous ADD COLUMN IF NOT EXISTS rappel_envoye_le TIMESTAMP;
