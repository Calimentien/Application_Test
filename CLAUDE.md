# Consignes pour les assistants

- Avant d'envoyer un changement : `npm test` et `npm run audit` doivent réussir.
- Ne pas désactiver ni assouplir un contrôle pour le faire passer ; corriger l'écran.
- Nouvelle page : l'ajouter à `PAGES` dans `audit/interface.test.js`.
- Sécurité (OWASP Top 10) : voir `SECURITE.md`. Toute nouvelle route du serveur va dans `tests/securite.test.js`.
- Ergonomie et contrôles manuels : voir `QUALITE.md`.
- Le dépôt est public : aucune donnée de placement réelle, ni dans le code ni dans les tests.

## Où modifier

- Nouvel organisme reconnu : un moteur dans `src/formats/` (il construit son résultat avec `compte.js`), puis une ligne dans `src/formats/index.js`.
- Menu latéral : `src/menu.js`, commun à l'application et aux pages du serveur.
- Écrans : `views.js` (accueil, organisme, comparaison), `placementviews.js`, `loanviews.js`, `synthese.js`, `accountview.js` ; morceaux partagés dans `ui.js`.
- Serveur : routes dans `server/app.js`, pages dans `server/pages.js`, fichiers JSON par `server/files.js`.
