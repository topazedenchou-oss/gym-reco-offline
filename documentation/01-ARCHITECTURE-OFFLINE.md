# 01 — Architecture Offline & Moteur WebAssembly (Wasm CPU)

## Principe général

L'application est conçue pour fonctionner **sans aucune connexion Internet à l'exécution** :
- Aucun CDN externe (`jsdelivr`, Google Fonts, API cloud) n'est appelé.
- Tous les poids des réseaux de neurones et les binaires WebAssembly sont servis localement depuis `frontend/public/models/` et `frontend/public/wasm/`.
- L'inférence IA s'exécute sur le **CPU du poste client** dans un **Web Worker dédié** ([faceWorker.js](../frontend/src/workers/faceWorker.js)), afin de ne jamais figer l'interface React.

```mermaid
flowchart LR
    Source["Photo / Vidéo locale / Webcam"] --> Engine["OfflineFaceEngine (faceEngine.js)"]
    Engine -->|"ImageBitmap (Zero-Copy)"| Worker["Web Worker : Human + TF.js Wasm SIMD"]
    Worker -->|"Modèles locaux (/models & /wasm)"| UI["Interface React (localhost:5173)"]
    UI -->|"POST /api/access/identify"| API["API Node.js Express (localhost:3001)"]
    API -->|"MySQL2 Pool"| DB[("MySQL 127.0.0.1:3306\ngym_reco_db")]
    DB <-->|"Administration & Tests"| PMA["phpMyAdmin\nhttp://localhost/phpmyadmin/"]
```

## Configuration Offline des Modèles & Wasm

Le script [setup-offline-assets.mjs](../scripts/setup-offline-assets.mjs) (`npm run setup:offline` dans `frontend/`) copie automatiquement depuis `node_modules` :
- **11 fichiers modèles** vers `frontend/public/models/` :
  - `blazeface.json` / `.bin` (détection de visage)
  - `facemesh.json` / `.bin` (repères géométriques)
  - `faceres.json` / `.bin` (extraction du vecteur d'identité 1024 dimensions)
  - `antispoof.json` / `.bin` et `liveness.json` / `.bin` (détection du vivant / anti-usurpation)
  - `models.json`
- **11 fichiers WebAssembly** vers `frontend/public/wasm/` :
  - `tfjs-backend-wasm.wasm`
  - `tfjs-backend-wasm-simd.wasm`
  - `tfjs-backend-wasm-threaded-simd.wasm` et `.worker.js`

## En-têtes de sécurité pour Wasm Multi-Thread (`SharedArrayBuffer`)

Dans [vite.config.js](../frontend/vite.config.js), les en-têtes suivants sont activés sur les serveurs `dev` et `preview` :
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Embedder-Policy: require-corp`

## Conformité RGPD & Données Biométriques

- L'enrôlement biométrique est bloqué côté frontend et backend (`HTTP 403`) tant que `biometric_consent` n'est pas validé (`1`).
- Seuls les vecteurs mathématiques normalisés (`embedding_vector`) et leur empreinte SHA-256 (`embedding_hash`) sont stockés en base.
- La suppression d'un membre supprime automatiquement ses vecteurs via `ON DELETE CASCADE`.
