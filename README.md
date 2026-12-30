# Suivi de mes placements

Application web pour comparer la performance de placements (crowdlending, assurance-vie / PER,
PEA / compte-titres, livrets, SCPI, crypto) à partir des exports CSV ou Excel de chaque organisme.

**Les données restent dans le navigateur** (stockage local). La version construite interdit à la page
tout envoi réseau. Conséquence : un autre appareil ou navigateur ne voit pas vos données — utilisez
« Sauvegarder mes données » puis « Restaurer une sauvegarde ».

## Utilisation

Le mode d’emploi complet, illustré, est dans [MANUEL.md](MANUEL.md).

1. Déposez un export. La première fois, indiquez l'organisme et le rôle des colonnes.
2. Les fichiers suivants de même format sont importés automatiquement, sans doublons.
3. Si un export ne contient pas la valeur du placement, ajoutez-la avec « Saisir une valeur ».

Une vingtaine d'exports sont reconnus sans aucune question (Bienprêter, Swaper, PeerBerry, Mintos, BoursoBank…) : la
liste, le fichier à télécharger et les règles de calcul propres à chacun sont dans le
[manuel](MANUEL.md#organismes-reconnus-automatiquement).

Pour essayer : « Voir avec des données d'exemple », ou importez `exemples/exemple-crowdlending.csv`.

## Ce qui est calculé

- **Gain** = valeur actuelle + retraits + revenus perçus − versements.
- **Rendement annualisé** : taux de rendement interne (TRI), à partir de 90 jours d'historique.
- **Base 100** : évolution hors effet des versements et retraits (méthode de Dietz modifiée).
  Plus les relevés de valeur sont rapprochés, plus la courbe est précise.
- **Historique complet** : à cocher si les versements importés remontent à l'ouverture ;
  sinon la première valeur connue sert de point de départ.

Les prêts à rembourser se suivent à part, à partir du tableau d'amortissement : une dette ne compte jamais dans les
placements. Écrans, notifications, sauvegardes : voir le [manuel](MANUEL.md).

## Version

Le bandeau indique la version « Année.Mois.Jour_Heure » (heure de Paris) du dernier changement du code.
Si elle est construite sans cette information (`docker compose up` lancé à la main), c’est l’heure de la construction.

## Développement

    npm install
    npm run dev      # serveur local
    npm test
    npm run audit    # ergonomie et accessibilité, dans un navigateur
    npm run build    # site statique dans dist/

L'audit demande Chromium (une fois : `npx playwright install chromium`). Voir [QUALITE.md](QUALITE.md)
pour les contrôles et [CONCEPTION.md](CONCEPTION.md) pour les blocs, les flux et les règles de performance.

## Mise en ligne (GitHub Pages)

Le flux `.github/workflows/pages.yml` teste, construit et publie le site à chaque mise à jour de `main`.

1. Une seule fois : sur GitHub, **Settings → Pages → Build and deployment → Source : GitHub Actions**.
2. Fusionnez le code dans `main`.
3. Le site est publié sur <https://calimentien.github.io/Application_Test/>.

Le site et le code sont publics, mais aucune donnée de placement n'y figure. Les données sont
enregistrées dans votre navigateur, dans un espace commun à tous les sites `calimentien.github.io` :
n'y publiez que des pages de confiance.

Ne déposez jamais vos exports réels dans ce dépôt.

## Version hébergée sur un VPS

Avec contrôle d’accès et données rangées par organisme : voir [deploy/VPS.md](deploy/VPS.md).
