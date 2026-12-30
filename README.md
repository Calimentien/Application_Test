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

Deux formats sont reconnus sans aucune question : l'export des opérations de **Bienprêter**
(complet, depuis l'ouverture), le relevé Excel d’**Afranga**, de **Bondora**, de **Debitum**, de **Lendermarket**, de **Loanch**, de **Mintos**, de **Modena**, de **Monefit**, de **Twino** ou de **Nectaro** et le relevé de compte de **Swaper**, de **PeerBerry** ou de **Hive5** (le premier import part de
l'ouverture ; les suivants peuvent ne couvrir qu'une période, à condition de reprendre une date
déjà importée). Hive5 ne distingue pas capital et intérêts dans ses remboursements : un montant qui
couvre la mise restante la solde et le surplus compte en intérêts ; un petit montant (20 % de la mise au
plus) est compté en intérêts.

**Maclear** est reconnu par son résumé des transactions (Excel) : des totaux sur une période. Chaque import date
ce qui a changé depuis le précédent ; le taux de rendement demande donc au moins deux dates, espacées de trois mois.

**La Première Brique** est aussi reconnue (classeur « Mes prêts » et « Mes revenus ») : chaque investissement
compte en versement à sa signature, le capital rendu en retrait, les intérêts, bonus et pénalités en revenus.
L'export ne donne pas les liquidités du compte.

Chaque taux de rendement est marqué **net** (impôts et prélèvements déduits) ou **brut**. Bienprêter est
net, comme Nectaro, Afranga, Debitum, Mintos et Twino (impôt retenu à la source) ; Swaper, PeerBerry, Hive5, Bondora, Lendermarket, Loanch, Maclear, Modena, Monefit et La Première Brique sont bruts ; les livrets réglementés BoursoBank (Livret A, LDDS, LEP, Jeune) sont nets. Un export de compte d’épargne **BoursoBank** (CSV) est aussi reconnu d’office : le premier import part de l’ouverture du compte. Le **PER BoursoBank** s’importe obligatoirement en deux fichiers, choisis ensemble ou l’un après l’autre quand l’application le demande (elle rappelle le premier et refuse qu’on le choisisse deux fois) : les opérations (les versements) et l’export des positions. Seuls des fichiers **Excel (.xlsx)** sont acceptés pour le PER : un export CSV est à enregistrer en .xlsx. La date de la valeur est lue dans le nom d’origine du fichier ; s’il a été renommé, l’application la demande. Pour les autres placements, précisez-le
dans leurs réglages.

Pour essayer : « Voir avec des données d'exemple », ou importez `exemples/exemple-crowdlending.csv`.

## Ce qui est calculé

- **Gain** = valeur actuelle + retraits + revenus perçus − versements.
- **Rendement annualisé** : taux de rendement interne (TRI), à partir de 90 jours d'historique.
- **Base 100** : évolution hors effet des versements et retraits (méthode de Dietz modifiée).
  Plus les relevés de valeur sont rapprochés, plus la courbe est précise.
- **Historique complet** : à cocher si les versements importés remontent à l'ouverture ;
  sinon la première valeur connue sert de point de départ.

## Prêts que je rembourse

Importez le tableau d’amortissement (Excel ou CSV) avec « + Importer » : il est reconnu à ses colonnes
date (ou « Échéance »), capital, intérêts et capital restant dû ; mensualité et assurance sont
facultatives. « Liste prêts » les récapitule, et « Synthèse » comme « Compare placements » ont une partie « Prêts ».
On peut indiquer l’organisme prêteur (à l’import ou sur la page du prêt) et filtrer « Liste prêts » par nom ou organisme.
Chaque prêt apparaît dans la catégorie « Prêts » du menu ; sa page montre le capital restant dû, la prochaine échéance, les intérêts et
l’assurance payés et à venir. Un prêt est une dette : il ne compte jamais dans les placements.
Réimporter sous le même nom remplace l’échéancier.

Les prêts sont rangés par banque (l’« organisme prêteur » indiqué sur la page du prêt) : une entrée
par banque dans le menu « Prêts », avec ses totaux, et un regroupement repliable dans « Liste prêts ».
Chaque prêt garde son propre échéancier.
Dans « Liste prêts », l’ampoule de chaque prêt est toujours verte : il n’a pas de données à renouveler.

## Exporter / Restaurer

La sauvegarde complète remplace toutes les données à la restauration. On peut aussi sauvegarder un seul
placement ou un seul prêt : restaurer ce fichier ne remplace que lui. Ce même élément peut être extrait
en CSV pour Excel (opérations et valeurs, ou échéancier) ; le CSV ne se restaure pas.

## Synthèse et rendement mensuel

La page « Synthèse » compare les types de placement et leurs organismes. Le rendement mensuel
(sur cette page et sur celle de chaque organisme) ignore l’effet des versements et retraits ;
entre deux relevés éloignés, le gain est réparti régulièrement sur la période.

## Placements par organisme

Comme les prêts par banque : le menu indique le nombre de placements de chaque organisme, « Liste
placements » les regroupe sous une ligne repliable avec leurs totaux, et la page d’un organisme qui en a
plusieurs les résume ; chacun a sa propre page (détail, type, suppression).

## Notifications

La cloche de la barre du haut signale les organismes dont la dernière donnée est trop ancienne. Le
délai se règle par type de placement (Livrets, Crowdlending…) dans « Administration / Notifications »,
de 1 à 18 mois ; il est de 3 mois tant qu’il n’a pas été changé. Un organisme qui a plusieurs types est
suivi séparément pour chacun. Les prêts, suivis par leur échéancier, ne sont pas concernés.

Dans « Liste placements », une ampoule précède chaque nom : verte si les données sont à jour, rouge
avec un point d’exclamation si une notification demande de les mettre à jour.

## Accueil et bandeau

L’accueil présente trois parties repliables : « Mes placements » et « Mes prêts » (synthèse, puis une carte par établissement),
puis « Activités ». La date et l’heure s’affichent au milieu du bandeau quand il y a la place ; sur un
téléphone elle est masquée. Plus la fenêtre est étroite, plus la forme est courte : jusqu’à l’heure seule.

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
