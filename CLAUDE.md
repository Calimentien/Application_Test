# Consignes pour les assistants

- Avant d'envoyer un changement : `npm test` et `npm run audit` doivent réussir.
- Ne pas désactiver ni assouplir un contrôle pour le faire passer ; corriger l'écran.
- Nouvelle page : l'ajouter à `PAGES` dans `audit/interface.test.js`.
- Sécurité (OWASP Top 10) : voir `SECURITE.md`. Toute nouvelle route du serveur va dans `tests/securite.test.js`.
- Ergonomie et contrôles manuels : voir `QUALITE.md`.
- Le dépôt est public : aucune donnée de placement réelle, ni dans le code ni dans les tests.
- Architecture : `tests/architecture.test.js` (lancé par `npm test`) refuse les dépendances en boucle, un `src/` qui dépend du serveur, un moteur de `src/formats/` utilisé hors du registre un fichier de plus de 250 lignes et une fonction de plus de 15 chemins possibles. Découper plutôt que relever la limite.
- Tests : un comportement se vérifie à un seul endroit ; où l'ajouter : voir `QUALITE.md`.
- Conception (blocs, flux, règles de performance) : voir `CONCEPTION.md`, à tenir à jour.
- Mode d'emploi : `MANUEL.md` (images dans `manuel/`, données fictives seulement) ; le corriger quand un écran ou une règle visible change.

## Où modifier

- Nouvel organisme reconnu : un fichier dans `src/formats/` qui décrit l'export avec `releve()`, une ligne dans `src/formats/index.js`, une entrée dans `RELEVES` (`tests/formats.test.js`), une ligne dans le tableau de `MANUEL.md`.
- Menu latéral : `src/menu.js`, commun à l'application et aux pages du serveur.
- Nouvelle page : une ligne dans `PAGES` de `views.js` et de `router.js`.
- Écrans : `home.js`, `comparison.js`, `synthese.js`, `placementviews.js`, `loantable.js` et `loanviews.js`, `loanoverview.js`, `accountview.js` ; morceaux partagés dans `ui.js`, groupes repliables et listes filtrées dans `fold.js`, courbes dans `linechart.js` (choix des courbes : `curvechoice.js`), tableau triable dans `sorttable.js`.
- Calculs : `perf.js` (gain, taux), `months.js` (mois par mois), `loans.js`, `alerts.js` ; dates et listes dans `dates.js` et `lists.js`.
- Données : `store.js` (modifier, sans jamais toucher l'état reçu), `validate.js` (tout nouveau champ enregistré).
- Serveur : routes dans `server/app.js`, pages du compte dans `server/accounts.js` et `server/pages.js`, fichiers JSON par `server/files.js`.
