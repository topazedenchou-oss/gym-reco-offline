# 06 — Module `camera-detection/` (Surveillance Usine, Drone & Camions)

Le dossier [camera-detection/](../camera-detection/README.md) est un module **100 % indépendant** du projet Gym (`database/`, `backend/`, `frontend/`, `gym_reco_db` restent intacts). Il réutilise le moteur offline Wasm (`@vladmandic/human`) et y ajoute la détection de véhicules (`truck`, `car`, `bus`, `motorcycle`), la lecture locale d'immatriculations (`tesseract.js`) et la déduplication des déplacements.

---

## 1. Ports, Base de Données & Structure

| Élément | Valeur / Chemin |
| :--- | :--- |
| **Base MySQL (phpMyAdmin)** | `factory_surveillance_db` ([schema.sql](../camera-detection/database/schema.sql), [seed.sql](../camera-detection/database/seed.sql)) |
| **Backend API** | `http://127.0.0.1:3002` ([camera-detection/backend/](../camera-detection/backend/src/server.js)) |
| **Frontend Web** | `http://localhost:5174` ([camera-detection/frontend/](../camera-detection/frontend/src/App.jsx)) |
| **Modèles IA & OCR offline** | `public/models/` (`13` fichiers dont `centernet` & `facemesh`), `public/wasm/` (`11`), `public/ocr/` (`14`) |

---

## 2. Déduplication & « Meilleure Capture »

- **1 seule ligne et 1 seule image par track** ([trackManager.js](../camera-detection/frontend/src/services/trackManager.js), [events.js](../camera-detection/backend/src/routes/events.js)) :
  - Lorsqu'une personne (employé reconnu, visage inconnu ré-identifié par cosinus/IoU, ou silhouette `person` CenterNet) entre puis marche dans l'usine, le même `track_key` est conservé (`seen_count` incrémenté, `last_seen_at` mis à jour).
  - **Remplacement automatique par la vue la plus nette (`upgrade_capture: true`)** : si la personne ou le véhicule démarre loin et flou puis se rapproche (`area >= bestArea * 1.35`), ou lorsque l'OCR lit enfin la plaque, l'ancienne miniature est supprimée sur disque (`deleteCaptureFile`) et remplacée par la frame rapprochée sur la même ligne SQL.

---

## 3. Caméra Spéciale Portail Avant Bas (`CAM-PORTAIL-BAS`)

- Enregistrée dans `camera_sources` avec `source_kind = 'plate_camera'` ([Surveillance Live](../camera-detection/frontend/src/pages/MonitorPage.jsx)).
- **Mode Date & Immatriculation uniquement** :
  - La détection des visages et des personnes est désactivée (`detectFaces: false`, `plateOnly: true`), supprimant tout faux positif visage sur les phares ou calandres.
  - Si le véhicule est très proche et que CenterNet ne dessine pas de boîte extérieure, `readCloseUpFramePlate` ([ocrService.js](../camera-detection/frontend/src/services/ocrService.js)) lit directement la plaque dans la zone centrale et crée un track dédupliqué `veh_plate_<PLAQUE>`.
- Dans [SurveillanceDashboard.jsx](../camera-detection/frontend/src/pages/SurveillanceDashboard.jsx), un filtre par caméra permet d'afficher uniquement les passages de `CAM-PORTAIL-BAS` et le compteur `Plaques lues`.

---

## 4. Remarques Techniques & Réglages Validés en Tests Réels (Jour / Nuit)

1. **Lecture OCR en Vidéo (`1x`)** :
   - Les captures pare-chocs sont réalisées **de manière synchrone avant tout `await`** afin que la vidéo ne dérive pas pendant l'initialisation de `tesseract.js` (`warmOcrWorker()` préchauffé au démarrage).
   - `extractPlateFromOcrText` gère les formats européens/algériens avec tirets ou espaces (`FW-633-FB`, `TRK-4582-DZ`, `12458-116-16`) et ré-essaie jusqu'à `12` fois (toutes les `2 s`) tant que le véhicule reste en `plate_pending`.
   - *Limite connue* : sur une plaque européenne très proche de la bande bleue `F`, un caractère parasite en préfixe peut parfois apparaître ; la plaque reste corrigeable d'un clic dans le Tableau de bord (`PATCH /api/events/:id/plate`).
2. **Scènes de Nuit & Faux Positifs sur Phares** :
   - De nuit, deux phares allumés + calandre + plaque forment un rectangle horizontal large (`ratio ~1.64`) que BlazeFace seul pouvait prendre pour un visage.
   - Correctifs en place dans [surveillanceWorker.js](../camera-detection/frontend/src/workers/surveillanceWorker.js) : réactivation de `face.mesh: true`, rejet des boîtes faciales hors proportions (`aspect < 0.50` ou `aspect > 1.28`), exclusion des visages situés dans le bas d'un véhicule (`isInsideVehicleLowerArea`), et abaissement de `object.minConfidence` à `0.24` pour capter les véhicules nocturnes.
3. **Inspecteur Visuel dans [SurveillanceDashboard.jsx](../camera-detection/frontend/src/pages/SurveillanceDashboard.jsx)** :
   - Chaque détection enregistre `capture_path`, `bbox_json` (`xPct`, `yPct`, `wPct`, `hPct`, `rawBox`) et `liveness_score`, permettant d'afficher l'encadré exact et toutes les valeurs brutes du modèle directement sur la page.
