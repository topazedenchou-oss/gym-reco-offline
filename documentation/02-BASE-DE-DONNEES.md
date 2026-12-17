# 02 — Base de Données MySQL (`gym_reco_db`)

La base de données locale est hébergée sous XAMPP (`127.0.0.1:3306`, moteur `InnoDB`, encodage `utf8mb4_unicode_ci`) et administrable depuis **`http://localhost/phpmyadmin/`**.

## Scripts SQL

- **Schéma** : [database/schema.sql](../database/schema.sql)
- **Jeu de test** : [database/seed.sql](../database/seed.sql)

## Schéma Entité-Association

```mermaid
erDiagram
    MEMBERS ||--o{ FACE_EMBEDDINGS : "possède (1..N)"
    MEMBERS ||--o{ SUBSCRIPTIONS : "souscrit"
    SUBSCRIPTION_PLANS ||--o{ SUBSCRIPTIONS : "définit"
    MEMBERS ||--o{ ACCESS_LOGS : "génère"
    KIOSK_DEVICES ||--o{ ACCESS_LOGS : "enregistre"
```

### Tables créées

1. **`members`** : identité du membre (`member_code`, `first_name`, `last_name`, `email`, `phone`, `status`), consentement RGPD (`biometric_consent`, `consent_date`).
2. **`face_embeddings`** : vecteurs faciaux JSON (`embedding_vector`, `vector_dim`, `model_version`, `embedding_hash` unique SHA-256, `quality_score`, `is_primary`), liés à `members` en `ON DELETE CASCADE`.
3. **`subscription_plans`** : formules d'abonnement (`Mensuel Classique`, `Trimestriel Premium`, `Annuel VIP`).
4. **`subscriptions`** : périodes de validité (`start_date`, `end_date`) et statut de paiement (`paid`, `pending`, `overdue`, `cancelled`).
5. **`kiosk_devices`** : bornes locales enregistrées (par défaut `KIOSK-ENTREE-01`).
6. **`access_logs`** : journal complet des tentatives (`granted`, `denied_expired`, `denied_unpaid`, `denied_suspended`, `denied_unknown`, `denied_spoof`), scores de confiance/liveness et temps CPU (`processing_ms`).
7. **`system_settings`** : paramètres configurables à chaud (`match_threshold = 0.62`, `liveness_threshold = 0.50`, `target_fps = 6`, `capture_resolution = 720p`, `cooldown_ms = 3500`).
8. **Vue `v_member_access_status`** : agrège chaque membre avec son dernier abonnement et le nombre de vecteurs faciaux enregistrés.

## Données de test pré-chargées (`seed.sql`)

| Code | Membre | Statut membre | Paiement | Consentement | Scénario testé |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `MBR-001` | Amine Benali | `active` | `paid` | `1` | Accès autorisé (`granted`) |
| `MBR-002` | Sarah Mansouri | `active` | `overdue` | `1` | Accès refusé impayé (`denied_unpaid`) |
| `MBR-003` | Karim Toumi | `expired` | `paid` (expiré) | `1` | Accès refusé expiré (`denied_expired`) |
| `MBR-004` | Nadia Khelifi | `active` | `paid` | `0` | Refus d'enrôlement sans consentement (`403`) |

## Commandes d'import / réinitialisation rapide (Windows XAMPP)

```powershell
Get-Content -Raw -Encoding UTF8 .\database\schema.sql | & C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4
Get-Content -Raw -Encoding UTF8 .\database\seed.sql | & C:\xampp\mysql\bin\mysql.exe -u root --default-character-set=utf8mb4 gym_reco_db
```
