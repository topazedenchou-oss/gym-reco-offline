# Protocole de Test des Interfaces — GymReco Offline

Ce protocole permet de valider **toutes les interfaces** (`Enrôlement`, `Borne Accueil`, `Tableau de bord`) ainsi que la base de données MySQL (`gym_reco_db` dans `http://localhost/phpmyadmin/`) en mode **100 % offline**, selon une progression logique en 4 phases :

1. **Phase 1 — Photo fixe (`.jpg` / `.png`)** : tests déterministes, reproductibles et sans caméra.
2. **Phase 2 — Vidéo locale (`.mp4` / `.webm`)** : validation du flux continu, du score *Liveness*, du `cooldown` et de la latence CPU Wasm.
3. **Phase 3 — Tableau de bord & Cohérence phpMyAdmin** : administration, seuils, alertes et RGPD.
4. **Phase 4 — Webcam en direct** : recette finale sur matériel réel.

---

## 0. Prérequis de démarrage

1. **XAMPP Control Panel** :
   - **MySQL** démarré (port `3306`).
   - **Apache** démarré (port `80`) pour consulter `http://localhost/phpmyadmin/`.
2. **Backend API** :
   ```powershell
   cd backend
   npm start
   ```
   Vérifier dans la barre supérieure de l'application que le badge affiche **`MySQL : Connecté (gym_reco_db)`**.
3. **Frontend Web** :
   ```powershell
   cd frontend
   npm run dev
   ```
   Ouvrir `http://localhost:5173`.
4. **Contrôle Offline (DevTools)** :
   - Ouvrir `F12` → onglet **Network** → vérifier qu'aucune requête ne part vers un domaine externe (uniquement `localhost` / `127.0.0.1`).

---

## Phase 1 — Tests sur Photos Fixes (Recommandé pour démarrer)

Préparez 2 ou 3 photos nettes de visages :
- **Photo A1** et **Photo A2** : deux photos différentes d'une même **Personne A** (ex. face + léger sourire/angle).
- **Photo B** : photo d'une **Personne B** (inconnue de la base).

### T1.1 — Refus d'enrôlement sans consentement RGPD (Interface *Enrôlement*)
1. Ouvrir l'onglet **Enrôlement**.
2. Remplir `Prénom = Test`, `Nom = PhotoA`, laisser **décochée** la case de consentement biométrique.
3. Sélectionner le mode **Photo test**, charger **Photo A1**, cliquer sur **`Capturer visage (0/3)`**.
4. Cliquer sur **`Enregistrer le membre et ses vecteurs`**.
- **Attendu** : message d'erreur rouge bloquant l'enregistrement tant que le consentement n'est pas coché.

### T1.2 — Enrôlement multi-photos d'un membre (Interface *Enrôlement* + phpMyAdmin)
1. Cocher la case de **consentement biométrique**.
2. Charger **Photo A2** (en plus de **Photo A1** déjà capturée) et cliquer à nouveau sur **`Capturer visage (1/3)`**.
3. Cliquer sur **`Enregistrer le membre et ses vecteurs`**.
- **Attendu UI** : message vert confirmant la création du membre avec `2 vecteur(s) enregistré(s) dans MySQL`.
- **Attendu phpMyAdmin** (`http://localhost/phpmyadmin/` → `gym_reco_db`) :
  - 1 nouvelle ligne dans `members` (`biometric_consent = 1`, `consent_date` renseignée).
  - 2 nouvelles lignes dans `face_embeddings` (`vector_dim = 1024`, `embedding_hash` unique).

### T1.3 — Test Anti-Usurpation (Liveness) sur photo fixe (Interface *Borne Accueil*)
1. Ouvrir l'onglet **Borne Accueil**, laisser le mode **Photo test** actif.
2. Vérifier que dans **Tableau de bord**, le `Seuil Liveness anti-spoof` est à `0.50`.
3. Charger **Photo A1** et cliquer sur **`Analyser la photo`**.
- **Attendu** :
  - Temps d'inférence affiché (`Latence : < 300 ms` après préchauffage), `Moteur : WASM`.
  - Si `Liveness < 0.50` : bandeau rouge **`denied_spoof`** (*Suspicion d'usurpation*) → prouve que le détecteur d'image plane fonctionne et que la tentative est journalisée dans `access_logs`.

### T1.4 — Test d'identification positive (`granted`) et règles métier sur Photo
> Pour tester la correspondance vectorielle et les statuts d'abonnement à partir de photos fixes :
1. Ouvrir **Tableau de bord → Seuils Wasm & Biométrie**.
2. Régler temporairement `Seuil Liveness anti-spoof = 0.05` et cliquer sur **`Enregistrer les paramètres`**.
3. Revenir sur **Borne Accueil** (mode **Photo test**) et analyser **Photo A2** (photo différente de celle enrôlée ou même personne) :
   - **Attendu (`granted`)** : cadre **vert** aligné sur le visage, bandeau vert avec nom du membre, confiance `>= 62 %`, et ligne `granted` ajoutée dans `access_logs`.
4. Aller dans **Tableau de bord → Membres**, cliquer sur **`Basculer paiement`** pour ce membre (passe en `overdue`).
5. Revenir sur **Borne Accueil** et cliquer sur **`Analyser la photo`** :
   - **Attendu (`denied_unpaid`)** : bandeau orange, motif `Abonnement impayé ou annulé`, statut `denied_unpaid` dans `access_logs`.
6. Charger **Photo B** (personne non enrôlée) et cliquer sur **`Analyser la photo`** :
   - **Attendu (`denied_unknown`)** : cadre **rouge**, bandeau rouge `Visiteur non identifié`, statut `denied_unknown`.
7. **Important** : avant la Phase 2, remettre `Seuil Liveness anti-spoof = 0.50` dans **Tableau de bord** et enregistrer.

---

## Phase 2 — Tests sur Vidéo Locale (`.mp4` / `.webm`)

### T2.1 — Lecture continue & Liveness réel (Interface *Borne Accueil*)
1. Vérifier que `Seuil Liveness anti-spoof` est revenu à **`0.50`**.
2. Remettre le membre test en statut `paid` via **`Basculer paiement`** dans **Tableau de bord**.
3. Dans **Borne Accueil**, sélectionner **Vidéo locale**, charger une courte vidéo de la **Personne A** (`.mp4` ou `.webm`) et cliquer sur **`Lire & analyser la vidéo`**.
- **Attendu** :
  - Suivi fluide du visage par le cadre sur la vidéo sans bloquer l'interface (Web Worker Wasm).
  - `Moteur : WASM`, `Latence` typiquement `< 300 ms`.
  - Score `Liveness >= 0.50` sur un visage réel en mouvement → bandeau vert **`granted`**.

### T2.2 — Validation du Cooldown (`cooldown_ms = 3500`)
1. Laisser tourner la vidéo en boucle pendant 10 secondes.
2. Ouvrir **Tableau de bord → Journal des passages** (ou phpMyAdmin `access_logs`).
- **Attendu** : au maximum ~1 ligne enregistrée toutes les `3.5 secondes` (pas d'insertion à chaque image).

### T2.3 — Enrôlement depuis une Vidéo locale (Interface *Enrôlement*)
1. Dans **Enrôlement**, basculer sur **Vidéo locale**, charger une vidéo de test et cliquer sur **`Capturer visage`** à 2 ou 3 instants différents.
- **Attendu** : captures multiples enregistrées proprement sans erreur.

---

## Phase 3 — Tests Tableau de bord & Base de Données phpMyAdmin

| Test | Action | Résultat attendu |
| :--- | :--- | :--- |
| **T3.1 Compteurs** | Cliquer sur **`Actualiser`** dans Tableau de bord | Les compteurs (`Membres inscrits`, `Visages enrôlés`, `Accès autorisés`, `Alertes / Impayés`) correspondent aux requêtes SQL dans `gym_reco_db` |
| **T3.2 Paramètres** | Modifier `Cadence CPU (FPS)` à `8` et sauvegarder | Valeur persistée dans `system_settings` (vérifiable dans phpMyAdmin) et appliquée au démarrage suivant de la borne |
| **T3.3 Suppression RGPD** | Supprimer le membre de test via l'icône corbeille | Le membre disparaît de `members` **et** ses vecteurs sont supprimés en cascade de `face_embeddings` (`access_logs.member_id` passe à `NULL`) |

---

## Phase 4 — Validation Finale sur Webcam

1. Sur **Borne Accueil**, sélectionner **Webcam** et cliquer sur **`Démarrer la webcam`**.
2. Vérifier la fluidité du flux (`480p` ou `720p`), l'affichage du cadre de détection, la détection du vivant (`Liveness`) et l'enregistrement dans `access_logs`.

---

## Grille de Recette

| Phase | Statut (OK / KO) | Latence moyenne observée (ms) | Commentaires |
| :--- | :---: | :---: | :--- |
| Phase 1 — Photos fixes | ☐ | | |
| Phase 2 — Vidéo locale | ☐ | | |
| Phase 3 — Admin & phpMyAdmin | ☐ | | |
| Phase 4 — Webcam live | ☐ | | |
