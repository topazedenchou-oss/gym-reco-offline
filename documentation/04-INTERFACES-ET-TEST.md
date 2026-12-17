# 04 — Interfaces Utilisateur & Protocole de Test

## Interfaces disponibles (`http://localhost:5173`)

### 1. Borne Accueil ([KioskPage.jsx](../frontend/src/pages/KioskPage.jsx))
- Sélecteur de source ([MediaSourceSelector.jsx](../frontend/src/components/MediaSourceSelector.jsx)) : **Photo test**, **Vidéo locale**, **Webcam**.
- Affichage temps réel sur `<canvas>` du cadre de détection et des métriques (`Moteur : WASM`, `Latence ms`, `Liveness %`).
- Bandeau de décision instantané : vert (`granted`), orange (`denied_unpaid`), rouge (`denied_expired`, `denied_unknown`, `denied_spoof`).

### 2. Enrôlement ([EnrollPage.jsx](../frontend/src/pages/EnrollPage.jsx))
- Formulaire d'inscription avec choix de formule d'abonnement et case obligatoire de **consentement biométrique RGPD**.
- Capture multi-angles (1 à 3 captures) à partir d'une **Photo test**, d'une **Vidéo locale** ou de la **Webcam**.

### 3. Tableau de bord ([AdminDashboard.jsx](../frontend/src/pages/AdminDashboard.jsx))
- Indicateurs du jour (membres inscrits, visages enrôlés, accès autorisés, alertes).
- Gestion des membres (bascule de paiement `paid` / `overdue`, suppression RGPD).
- Réglage à chaud des paramètres Wasm et biométriques (`match_threshold`, `liveness_threshold`, `target_fps`, `capture_resolution`).
- Consultation en direct du journal `access_logs`.

## Protocole de test progressif

Le protocole complet de recette pas-à-pas (Phase 1 **Photos fixes** → Phase 2 **Vidéo locale** → Phase 3 **Tableau de bord & phpMyAdmin** → Phase 4 **Webcam**) est détaillé dans :

- [PROTOCOLE_TEST_INTERFACES.md](../docs/PROTOCOLE_TEST_INTERFACES.md)
