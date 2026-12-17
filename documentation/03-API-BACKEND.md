# 03 — API Backend Node.js / Express & Tests

Le serveur backend écoute par défaut sur `http://127.0.0.1:3001` et se connecte à la base locale `gym_reco_db` via `mysql2/promise` ([db.js](../backend/src/config/db.js)).

## Configuration (`.env`)

Exemple fourni dans [backend/.env.example](../backend/.env.example) :

```env
PORT=3001
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=gym_reco_db
CORS_ORIGIN=http://localhost:5173
```

## Endpoints REST implémentés

| Méthode | Route | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Vérifie l'état de l'API et la connexion MySQL (`SELECT 1`). |
| `GET` | `/api/members` | Liste les membres avec leur statut issu de `v_member_access_status`. |
| `GET` | `/api/members/plans` | Liste les formules d'abonnement actives. |
| `POST` | `/api/members` | Crée un membre (et un abonnement initial optionnel) en transaction SQL. |
| `PATCH` | `/api/members/:id` | Met à jour le statut, le consentement RGPD (purge des vecteurs si retrait) ou le paiement. |
| `DELETE` | `/api/members/:id` | Supprime un membre et ses vecteurs associés (`ON DELETE CASCADE`). |
| `POST` | `/api/members/:id/embeddings` | Normalise (L2), hache (SHA-256) et enregistre 1..N vecteurs si `biometric_consent = 1`. |
| `POST` | `/api/access/identify` | Vérifie le score *liveness*, recherche le meilleur match cosinus, évalue l'abonnement et journalise dans `access_logs`. |
| `POST` | `/api/access/identify-batch` | Identifie simultanément jusqu'à 10 visages d'une même frame avec cooldown de journalisation par membre. |
| `GET` | `/api/access/logs` | Retourne l'historique des passages (filtrable par `status` et `limit`). |
| `GET` | `/api/dashboard/stats` | Statistiques globales, compteurs du jour et liste des alertes impayés/expirés. |
| `GET` / `PUT` | `/api/settings` | Lecture et mise à jour des seuils stockés dans `system_settings`. |

## Logique de Matching & Règles d'Accès ([matchingService.js](../backend/src/services/matchingService.js))

1. **Anti-usurpation** : si `liveness_score < liveness_threshold` → `denied_spoof`.
2. **Normalisation & Similarité Cosinus** : le vecteur capturé est normalisé L2 puis comparé à tous les vecteurs des membres ayant `biometric_consent = 1`. Si le meilleur score `< match_threshold` → `denied_unknown`.
3. **Règles métier** (`evaluateMemberAccess`) :
   - Compte `suspended` → `denied_suspended`
   - Aucun abonnement ou `expired` ou `end_date < aujourd'hui` → `denied_expired`
   - Paiement `overdue` ou `cancelled` → `denied_unpaid`
   - Sinon → **`granted`** (`allowed: true`)

## Tests Automatisés (Vitest)

Les tests unitaires ([matchingService.test.js](../backend/tests/matchingService.test.js)) et d'intégration BDD ([api.integration.test.js](../backend/tests/api.integration.test.js)) s'exécutent via :

```powershell
cd backend
npm test
```

Résultat validé : **2 fichiers de test, 10 tests passés**.
