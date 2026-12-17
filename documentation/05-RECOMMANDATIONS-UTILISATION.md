# 05 — Recommandations d'Utilisation (Enrôlement & Détection)

Ce guide regroupe les bonnes pratiques pour obtenir une reconnaissance fiable et rapide en mode **100 % offline** (Wasm CPU), tant lors de l'enrôlement des membres que lors de la détection en **Vidéo locale** ou **Webcam**.

---

## 1. Durant l'Enrôlement (les 3 captures dans [Enrôlement](../frontend/src/pages/EnrollPage.jsx))

L'enrôlement accepte jusqu'à **3 captures** par membre (`members` → `face_embeddings`). La qualité de ces 3 références détermine directement la fiabilité de la reconnaissance en borne.

### Ce qu'il faut faire pour les 3 photos / captures
1. **Capture #1 — Face neutre (référence principale)** :
   - Visage bien centré, regard vers l'objectif, expression neutre, bouche fermée.
2. **Capture #2 — Léger angle horizontal (~10° à 20°)** :
   - Tête légèrement tournée vers la gauche ou la droite (ou léger sourire), afin d'aider le modèle lorsque le membre n'arrive pas parfaitement de face devant la borne.
3. **Capture #3 — Variante réaliste d'usage** :
   - Léger changement d'angle opposé ou d'éclairage, ou **avec / sans lunettes** si le membre en porte régulièrement.

### Conditions techniques à respecter à l'enrôlement
- **Un seul visage sur l'image** : lors de la capture d'enrôlement, seule la personne à inscrire doit être visible devant la caméra ou sur la photo (sinon le premier visage détecté est enregistré).
- **Vérifier l'indicateur `Qualité`** : chaque capture doit afficher un score net (recommandé **`>= 75 %`**). Si le score est faible, reprendre la photo dans de meilleures conditions d'éclairage.
- **Éclairage & netteté** : privilégier une lumière frontale homogène ; éviter les photos floues, surexposées, en contre-jour ou les visages masqués (casquette basse, lunettes de soleil, main devant le visage).
- **Consentement RGPD obligatoire** : cocher la case de consentement biométrique avant d'enregistrer (sans cela, l'API rejette les vecteurs avec `HTTP 403`).
- **Synchronisation avec la Borne** : après avoir enregistré un nouveau membre, cliquer sur **`Sync`** dans **Borne Accueil** (ou attendre le rafraîchissement automatique toutes les `30 s`) pour charger immédiatement les nouveaux vecteurs dans le cache mémoire.

---

## 2. Pour une Détection Correcte en Vidéo Locale ou Webcam ([Borne Accueil](../frontend/src/pages/KioskPage.jsx))

La borne exécute la détection en continu à vitesse réelle (`1x`) jusqu'à **10 visages simultanément** (`maxDetected: 10`), avec redimensionnement rapide à `480px` de large et comparaison locale en mémoire (`< 1 ms`).

### Conditions de prise de vue (Webcam & Vidéo)
- **Distance & taille du visage** : le visage doit être suffisamment lisible à l'écran (en webcam, positionner le membre entre **0,5 m et 1,5 m**). Dans une vidéo à plan très large où les visages ne font que quelques pixels (`< 20 px` après redimensionnement à `480px`), la détection sera ignorée.
- **Luminosité** : éviter le contre-jour (porte vitrée ou fenêtre lumineuse juste derrière le membre) qui assombrit le visage.
- **Orientation** : la rotation faciale est activée (`rotation: true`), mais un profil complet à `90°` ou un visage baissé reste difficile à identifier ; orienter la caméra face au sens de passage.

### Réglage des seuils dans [Tableau de bord](../frontend/src/pages/AdminDashboard.jsx) (`system_settings`)
- **`Seuil similarité cosinus` (`match_threshold`, défaut `0.62`)** :
  - Si la bonne personne apparaît avec un score juste en dessous (ex. `56 %–60 %` sur une vidéo difficile) et reste en `Inconnu`, abaisser progressivement le seuil à **`0.55`–`0.58`**.
  - Si deux personnes différentes risquent d'être confondues, augmenter le seuil à **`0.65`–`0.70`**.
- **`Seuil Liveness anti-spoof` (`liveness_threshold`, défaut `0.50`)** :
  - **En Vidéo locale et Webcam** : conserver **`0.50`** pour bloquer les tentatives d'usurpation par photo imprimée ou écran (`denied_spoof`).
  - **En mode Photo test uniquement** : une photo fixe peut déclencher `denied_spoof` à `0.50` ; pour tester les statuts métier (`granted`, `denied_unpaid`, `denied_expired`) sur photo fixe, abaisser temporairement ce seuil (ex. `0.05`), puis le **remettre à `0.50`** pour la vidéo et la webcam.
- **`Résolution webcam` & `Cooldown`** :
  - Sur un PC peu puissant si la `Latence` dépasse `300 ms`, passer la résolution à **`480p`** (CPU léger).
  - Le **`cooldown_ms`** (défaut `3500 ms`) est appliqué **par membre** côté serveur : plusieurs personnes présentes en même temps sont toutes identifiées immédiatement sans se bloquer mutuellement.
