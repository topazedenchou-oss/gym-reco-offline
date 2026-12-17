# GymReco Offline — Reconnaissance & Identification Faciale (CPU/Wasm + MySQL/phpMyAdmin)

Application web **100 % offline** de contrôle d'accès et d'identification des membres pour salle de sport.

## Architecture locale
- **Base de données** : MySQL / MariaDB (`gym_reco_db` sur `127.0.0.1:3306`), administrable via `http://localhost/phpmyadmin/` (XAMPP).
- **Backend API** : Node.js + Express + `mysql2` (`http://127.0.0.1:3001`).
- **Frontend IA Offline** : React + Vite + `@vladmandic/human` exécuté en **Web Worker** sur **WebAssembly (Wasm) SIMD CPU** avec modèles et binaires `.wasm` locaux (`frontend/public/models/` et `frontend/public/wasm/`).

## Démarrage rapide (Offline)

1. **Base de données & phpMyAdmin**
   - Ouvrez **XAMPP Control Panel** et assurez-vous que **MySQL** (et **Apache** pour `http://localhost/phpmyadmin/`) sont démarrés.
   - La base `gym_reco_db` peut être réinitialisée à tout moment via `database/schema.sql` puis `database/seed.sql`.

2. **Lancer le Backend API**
   ```powershell
   cd backend
   npm start
   ```

3. **Lancer le Frontend**
   ```powershell
   cd frontend
   npm run dev
   ```
   Ouvrez ensuite `http://localhost:5173`.

## Tests automatisés
```powershell
cd backend
npm test
```
