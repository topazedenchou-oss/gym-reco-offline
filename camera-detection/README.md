# FactoryWatch (`camera-detection`) — Surveillance Usine / Drone & Camions Offline

Module indépendant conservant le projet Gym intact (`gym_reco_db` / ports `3001` et `5173`).

## Architecture locale
- **Base de données** : `factory_surveillance_db` (MySQL `127.0.0.1:3306`, consultable dans `http://localhost/phpmyadmin/`).
- **Backend API** : `http://127.0.0.1:3002` (`camera-detection/backend/`).
- **Frontend Surveillance** : `http://localhost:5174` (`camera-detection/frontend/`).
- **Modèles IA & OCR 100 % offline** :
  - `public/models/` : BlazeFace, FaceRes, AntiSpoof, Liveness, **CenterNet** (`person`, `truck`, `car`, `bus`, `motorcycle`).
  - `public/wasm/` : TensorFlow.js Wasm SIMD.
  - `public/ocr/` : `tesseract.js` + `eng.traineddata.gz` pour la lecture locale d'immatriculations.

## Démarrage rapide
1. **Backend (`port 3002`)** :
   ```powershell
   cd camera-detection/backend
   npm start
   ```
2. **Frontend (`port 5174`)** :
   ```powershell
   cd camera-detection/frontend
   npm run dev
   ```
   Ouvrir `http://localhost:5174`.
