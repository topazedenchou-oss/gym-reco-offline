# Documentation du Projet — GymReco Offline

Bienvenue dans la documentation technique et fonctionnelle de **GymReco Offline**, une application web de **reconnaissance et d'identification faciale pour salle de sport** fonctionnant **100 % hors ligne** (CPU + WebAssembly SIMD, Node.js/Express, MySQL/phpMyAdmin).

## Sommaire

1. [01 — Architecture Offline & Moteur Wasm CPU](01-ARCHITECTURE-OFFLINE.md)
   - Vue d'ensemble des 3 couches locales
   - Pipeline Web Worker `@vladmandic/human` + TensorFlow.js WebAssembly SIMD
   - Gestion des modèles locaux (`public/models/` et `public/wasm/`) et en-têtes COOP/COEP
2. [02 — Base de Données MySQL (`gym_reco_db` / phpMyAdmin)](02-BASE-DE-DONNEES.md)
   - Modèle Entité-Association (7 tables + 1 vue)
   - Jeu de données de test (`MBR-001` à `MBR-004`)
   - Guide d'importation et de vérification dans `http://localhost/phpmyadmin/`
3. [03 — API Backend Node.js / Express & Tests](03-API-BACKEND.md)
   - Configuration locale (`backend/.env`)
   - Liste complète des routes REST (`/api/health`, `/api/members`, `/api/access`, `/api/dashboard`, `/api/settings`)
   - Calcul de similarité cosinus, règles d'accès et suite de tests Vitest (`10/10` passés)
4. [04 — Interfaces Utilisateur & Protocole de Test](04-INTERFACES-ET-TEST.md)
   - Présentation des onglets **Borne Accueil**, **Enrôlement** et **Tableau de bord**
   - Modes de test **Photo test**, **Vidéo locale** et **Webcam**
   - Protocole de recette complet et liens vers [PROTOCOLE_TEST_INTERFACES.md](../docs/PROTOCOLE_TEST_INTERFACES.md)
5. [05 — Recommandations d'Utilisation (Enrôlement & Détection)](05-RECOMMANDATIONS-UTILISATION.md)
   - Bonnes pratiques pour les 3 captures d'enrôlement (angles, qualité, consentement, sync)
   - Conditions optimales de détection en vidéo locale et webcam (distance, éclairage, réglage des seuils `match_threshold` et `liveness_threshold`)
6. [06 — Module `camera-detection/` (Surveillance Usine, Drone & Camions)](06-MODULE-CAMERA-DETECTION.md)
   - Base `factory_surveillance_db`, déduplication & « Meilleure Capture », caméra spéciale `CAM-PORTAIL-BAS` (Date & Immatriculation uniquement) et remarques techniques jour/nuit
