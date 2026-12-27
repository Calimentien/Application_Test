# Qualité : contrôles automatiques et manuels

## Automatiques

GitHub lance `npm test` puis `npm run audit` à chaque envoi de code. Sur `main`, la publication
(GitHub Pages et VPS) n'a lieu que si les deux réussissent. Le détail d'un échec est dans l'onglet
**Actions** du dépôt.

L'audit (`audit/interface.test.js`) ouvre la version serveur avec des données fictives, en thème clair
et sombre, à 1280, 900, 390 et 320 pixels de large. Il échoue en cas de :

- page qui déborde ou tableau des placements coupé ;
- texte trop peu contrasté, champ peu visible ;
- champ, bouton, lien ou graphique sans nom ;
- titre principal absent ou en double ;
- erreur dans le navigateur ;
- recherche ou déconnexion impossible sur téléphone, focus clavier invisible.

Une nouvelle page s'ajoute à la liste `PAGES` de l'audit.

## À la main, après un changement d'écran

- Lecture avec un lecteur d'écran (NVDA, VoiceOver).
- Zoom du navigateur à 200 %.
- Essai sur un vrai téléphone.
- Jugement d'ensemble : ce qu'on voit en premier, clarté des libellés, nombre d'étapes.

L'audit ne couvre pas la version GitHub Pages, ni les fenêtres de dialogue d'import et de saisie.
