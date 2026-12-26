# Contrat JSON de l'API des rendez-vous (T09.4)

Toutes les routes répondent en JSON. L'authentification se fait par le cookie `jeton` (JWT signé).
Les dates sont au format `AAAA-MM-JJTHH:MM`, alignées sur 30 minutes (heure de Rabat, stockée sans fuseau).

| Méthode | Route | Rôle | Corps | Réponse réussie |
|---|---|---|---|---|
| POST | `/rendez-vous` | client | `{ garage_id, prestation_id, debut }` | 201 `{ id, debut, etat }` |
| GET | `/rendez-vous/moi` | client | — | 200 `[{ id, debut, etat, garage_id, garage, adresse, ville, telephone, prestation, duree_min, prix_mad }]` |
| PATCH | `/rendez-vous/:id/annuler` | client | — | 200 `{ id, etat: "annule" }` |
| PATCH | `/rendez-vous/:id/changer` | client | `{ debut }` | 200 `{ id, debut }` |
| PATCH | `/rendez-vous/:id/statut` | garage | `{ etat }` (`confirme`, `annule`, `termine`) | 200 `{ id, etat }` |
| GET | `/rendez-vous/planning?date=AAAA-MM-JJ&vue=jour\|semaine` | garage | — | 200 `[{ debut, statut, rendez_vous_id, etat, client, prestation }]` (les trois derniers sont `null` sans rendez-vous) |

## Erreurs

- 400 : donnée absente ou mal formée, prestation qui n'appartient pas au garage.
- 401 : pas de jeton valide. 403 : mauvais rôle.
- 404 : rendez-vous introuvable, ou qui n'appartient pas à l'utilisateur (on ne révèle pas son existence).
- 409 : créneau déjà pris (la réponse contient `suggestions`, une liste de jusqu'à 3 créneaux libres), annulation ou changement moins de 2 heures avant, rendez-vous déjà annulé ou terminé.

Exemple de 409 :

```json
{ "erreur": "Ce créneau est déjà pris. Voici d’autres créneaux disponibles.", "suggestions": ["2027-01-10T10:00", "2027-01-10T10:30"] }
```

## Règles

- Une réservation occupe `durée de la prestation / 30` créneaux consécutifs, libres, du même garage.
- L'état du rendez-vous est `a_confirmer` à la création, puis `confirme`, `annule` ou `termine`.
- L'annulation, le changement et la libération des créneaux se font dans une seule transaction.
