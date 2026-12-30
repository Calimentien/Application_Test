# Qualité : contrôles automatiques et manuels

## Automatiques

GitHub lance `npm test` puis `npm run audit` à chaque envoi de code. Sur `main`, la publication
(GitHub Pages et VPS) n'a lieu que si les deux réussissent. Le détail d'un échec est dans l'onglet
**Actions** du dépôt.

| Commande | Contrôles | Durée |
|---|---|---|
| `npm test` | imports, calculs, serveur et sécurité, architecture (détail dans [CONCEPTION.md](CONCEPTION.md#les-contrôles)) | moins de 10 s |
| `npm run audit` | chaque page et les principaux parcours, dans un navigateur | environ 20 s |

L'audit (`audit/interface.test.js`) ouvre la version serveur avec des données fictives : en thème clair à 1280, 1100,
960, 900, 390 et 320 pixels de large, en thème sombre à 1280 et 390 (seules les couleurs changent). Il échoue en cas de :

- page qui déborde ou tableau des placements coupé ;
- texte trop peu contrasté, champ peu visible ;
- champ, bouton, lien ou graphique sans nom ;
- titre principal absent ou en double ;
- erreur dans le navigateur ;
- parcours impossible : recherche, déconnexion, clavier, notifications, renommage, import du PER…

## Ajouter un contrôle, sans en faire trop

- **Un organisme** : une entrée dans `RELEVES` (`tests/formats.test.js`), avec un export inventé et ce qu'on doit y lire.
  Les refus (opération inconnue, autre monnaie) sont alors vérifiés sans rien écrire de plus.
- **Un champ enregistré** : une valeur acceptée et une refusée dans les deux listes « données non fiables » de `tests/securite.test.js`.
- **Un calcul** : dans `tests/app.test.js`. **Un parcours à l'écran** : un `usage` dans l'audit, seulement s'il n'est pas déjà couvert.
- Ne pas vérifier deux fois la même chose, ni la mise en forme d'un texte.

Une nouvelle page s'ajoute à la liste `PAGES` de l'audit.

## À la main, après un changement d'écran

- Lecture avec un lecteur d'écran (NVDA, VoiceOver).
- Zoom du navigateur à 200 %.
- Essai sur un vrai téléphone.
- Jugement d'ensemble : ce qu'on voit en premier, clarté des libellés, nombre d'étapes.

L'audit ne couvre pas la version GitHub Pages ni, à part le PER, les fenêtres d'import et de saisie.
