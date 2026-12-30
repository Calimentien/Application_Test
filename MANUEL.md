# Mes placements — manuel utilisateur

« Mes placements » rassemble les exports de vos organismes financiers pour suivre vos placements et vos prêts au même
endroit. Toutes les images de ce manuel montrent des **données fictives**.

## Sommaire

1. [Démarrer](#1-démarrer)
2. [Se repérer](#2-se-repérer)
3. [L'accueil](#3-laccueil)
4. [Ajouter des données](#4-ajouter-des-données)
5. [Suivre vos placements](#5-suivre-vos-placements)
6. [Suivre vos prêts](#6-suivre-vos-prêts)
7. [Être prévenu des données à actualiser](#7-être-prévenu-des-données-à-actualiser)
8. [Sauvegarder, restaurer, effacer](#8-sauvegarder-restaurer-effacer)
9. [Administration](#9-administration)
10. [Comprendre les chiffres](#10-comprendre-les-chiffres)
11. [En cas de problème](#11-en-cas-de-problème)

## 1. Démarrer

**Les quatre étapes :**

1. Connectez-vous à l'adresse de votre application.
2. Cliquez sur **+ Importer** et choisissez l'export téléchargé sur le site d'un organisme.
3. Répondez aux questions posées, s'il y en a.
4. Regardez le résultat sur l'**Accueil**.

![Écran de connexion](manuel/connexion.png)

L'icône en forme d'œil affiche le mot de passe saisi.

- Vous êtes **déconnecté après 15 minutes sans activité**, et au plus tard 12 heures après la connexion.
- Après **10 mots de passe erronés**, attendez **5 minutes** avant de réessayer.
- Pour partir, cliquez sur **Se déconnecter** (dans le menu sur téléphone).

Deux rôles existent. L'**administrateur** peut tout faire. Le compte en **lecture seule** consulte les placements et les
prêts : il n'a ni import, ni saisie, ni réglages.

> **Version publiée sur GitHub Pages :** sans compte ni connexion. Les données restent dans votre navigateur ; un autre
> appareil ne les voit pas. Le chapitre 9 ne la concerne pas, sauf « Notifications ».

## 2. Se repérer

| Zone | À quoi elle sert |
|---|---|
| Bandeau du haut | Version, recherche d'un placement, date, cloche des notifications, **+ Importer**, **Saisir une valeur** |
| Menu **Global** | Synthèse, Compare placements, Liste placements, Liste prêts |
| Menus **Placements** et **Prêts** | Un raccourci par organisme et par banque, avec leur nombre d'éléments |
| Menu **Gestion des données** | Importer, Exporter / Restaurer |
| Menu **Administration** | Gestion utilisateurs, Activités, Notifications, Mon mot de passe |

Chaque partie du menu se replie en cliquant sur son titre. Sur téléphone, le bouton **☰** ouvre le menu, qui contient
aussi la recherche et la déconnexion. La saisie manuelle se trouve alors sur la page **Importer**.

![L'application sur téléphone](manuel/telephone.png)

## 3. L'accueil

L'accueil est découpé en trois parties, séparées par un trait et repliables d'un clic sur leur titre, comme dans la Synthèse.

- **Mes placements** : la synthèse (valeur totale, capital investi, gain, rendement), puis une carte par organisme.
- **Mes prêts** : la synthèse (restant dû, mensualités, intérêts à payer, part remboursée), puis une carte par banque.
- **Activités** : ce qu'il reste **à faire** et les derniers fichiers importés.

Cliquez sur une carte pour ouvrir le détail.

![Page d'accueil](manuel/accueil.png)

## 4. Ajouter des données

### Importer un fichier

Cliquez sur **+ Importer**, ou glissez le fichier sur n'importe quelle page. Plusieurs fichiers peuvent être déposés à
la fois. Formats acceptés : **Excel (.xlsx)** et **CSV**. Les anciens fichiers `.xls` sont à enregistrer en `.xlsx`.

![Page Importer](manuel/importer.png)

La page **Importer** rappelle jusqu'à quelle date vont les données de chaque organisme.

Après un import, un message indique le nombre de données ajoutées et mises à jour. Le bouton **Annuler** de ce message
revient en arrière, tant que vous ne changez pas de page. Réimporter un même fichier ne crée pas de doublons.

### Organismes reconnus automatiquement

**Le premier import part toujours de l'ouverture du compte.** Les suivants peuvent ne couvrir qu'une période, à condition
de reprendre au moins une date déjà importée. Cette règle ne concerne ni La Première Brique, ni le PER, ni l'assurance vie.

| Organisme | Fichier à télécharger | Rendement affiché |
|---|---|---|
| Afranga | Relevé de compte (Excel) | net |
| Bienprêter | Export des opérations | net |
| Bondora (Go & Grow) | Relevé de compte (Excel) | brut |
| BoursoBank, compte d'épargne (Livret A, Bourso+…) | Export du compte (CSV ou Excel) | net pour les livrets réglementés et le Bourso+, sinon à préciser |
| BoursoBank, assurance vie | **Deux fichiers** (Excel ou CSV) : mouvements et positions | brut |
| BoursoBank, PER | **Deux fichiers Excel** : opérations et positions | brut |
| Debitum | Relevé de compte (Excel, « Account statement ») | net |
| Hive5 | Relevé de compte | brut |
| La Première Brique | Classeur « Mes prêts » et « Mes revenus » | brut |
| Lendermarket | Relevé de compte (Excel ou CSV, une colonne par information) | brut |
| Loanch | Relevé des transactions (Excel ou CSV, « Transactions ») | brut |
| Maclear | Liste des transactions (Excel : Date, Details, Amount) | brut |
| Mintos | Relevé de compte en français (Excel ou CSV) | net |
| Modena (Vault) | Relevé des transactions (Excel, « Transactions ») | brut |
| Monefit | Relevé en français (CSV ou Excel) | brut |
| Nectaro | Relevé de compte (Excel, avec la feuille « Portefeuille ») | net |
| PeerBerry | Relevé de compte | brut |
| Swaper | Relevé de compte (« Account statement ») | brut |
| Trade Republic (compte espèces) | Export des opérations (CSV ou Excel, avec tous les titres de colonnes) | net |
| Twino | Relevé de compte (Excel, « Account statement ») | net |

« Net » : l'export donne les impôts retenus, ils sont déduits. « Brut » : le rendement est calculé avant impôts.

Quelques organismes ont une règle particulière :

- **Hive5** ne sépare pas le capital des intérêts. Un remboursement qui couvre la mise restante la solde, et le surplus
  compte en intérêts ; un petit montant (20 % de la mise au plus) est compté en intérêts.
- **La Première Brique** : chaque investissement compte en versement à sa signature, le capital rendu en retrait, les
  intérêts, bonus et pénalités en revenus. Les liquidités du compte ne figurent pas dans l'export.
- **Swaper** : la liste des prêts en cours est refusée, seul le relevé de compte convient.
- **Trade Republic** : les achats de titres ne sont pas encore pris en charge.
- **Maclear** : le « résumé » par totaux est refusé, exportez la liste des transactions. Les petites sommes que Maclear
  ajoute à un investissement (10 % au plus), et la remise obtenue sur le marché secondaire, comptent en bonus.
- **Livret Bourso+** : les prélèvements sociaux et fiscaux de l'export sont déduits du rendement. Les intérêts ne sont versés
  qu'au 31 décembre : ceux de l'année en cours n'apparaissent pas avant.
- **Assurance vie BoursoBank** : choisissez les deux fichiers ensemble, comme pour le PER. La date de la valeur est la plus
  récente du fichier des positions. Un seul contrat est suivi : les fichiers d'un second contrat s'ajouteraient au premier.
- **PER BoursoBank** : choisissez les deux fichiers ensemble, ou le second quand l'application le demande. La date de la
  valeur est lue dans le nom d'origine du fichier ; si vous l'avez renommé, l'application vous la demande.

### Un autre organisme

La première fois, l'application demande comment lire le fichier : l'organisme, le type de placement, et le rôle de chaque
colonne. Les fichiers suivants de même forme sont importés sans question.

![Description d'un nouveau format](manuel/nouveau-format.png)

Si le fichier donne le solde du compte, les intérêts y sont déjà compris : choisissez **Ignorer** pour ces opérations,
sinon le gain serait compté deux fois.

### Saisir une valeur à la main

Utilisez **Saisir une valeur** quand un export ne contient pas la valeur du placement, ou pour un placement sans export.
Choisissez le placement (ou **Nouveau placement**), la date, la valeur, et si besoin le montant versé. Un montant versé
négatif est compté comme un retrait.

![Saisie d'une valeur](manuel/saisie.png)

### Importer un prêt

Importez le **tableau d'amortissement** fourni par la banque. Il doit comporter des colonnes date (ou échéance), capital,
intérêts et capital restant dû ; mensualité et assurance sont facultatives. Donnez un nom au prêt et, si vous le
souhaitez, l'organisme prêteur. Réimporter sous le même nom remplace l'échéancier.

## 5. Suivre vos placements

### Changer un livret, un PER ou un PEA de banque

Ouvrez le placement : dans **Réglages des placements**, le champ **Organisme bancaire** indique sa banque. Choisissez une
banque déjà connue ou saisissez-en une nouvelle. Le menu, la liste, l'accueil, la Synthèse et la cloche rangent alors le
placement sous cette banque. Son historique ne change pas. Videz le champ pour revenir à l'organisme d'origine.

![Organisme bancaire d'un placement](manuel/banque.png)

Les fichiers continuent de se rattacher à l'organisme qui les a fournis : un nouveau fichier du même organisme met à
jour le même placement. Un fichier exporté depuis une autre banque crée un placement distinct.

### Renommer un placement ou un prêt

Faites un **clic droit** sur son nom (dans une liste, ou sur le titre de sa page), puis choisissez **Renommer**. Sur une
tablette ou un téléphone Android, un appui long ouvre le même menu ; au clavier, placez-vous sur le nom dans une liste
puis utilisez **Maj + F10** ou la touche menu. Sur iPhone et iPad, qui n'ont pas de clic droit, faites-le depuis un
ordinateur.

![Renommer par clic droit](manuel/renommer.png)

Le nouveau nom apparaît partout. Pour un compte qui porte le nom de son organisme (Bienprêter, Swaper…), c'est le nom
affiché dans le menu, sur l'accueil et dans les titres qui change. L'historique ne change pas, un nouvel import met toujours à jour le même placement ou
prêt, et la règle brut ou net d'impôts suit le nom d'origine, qui reste indiqué sur la page. Laissez le champ vide pour
reprendre ce nom d'origine. Un nom déjà utilisé est refusé.

### Ouvrir le site d'un organisme

Faites un **clic droit** sur le nom d'un placement, d'un prêt, d'un organisme ou d'une banque, puis choisissez
**Ajouter le site web** (ou **Modifier le site web**). Copiez l'adresse depuis votre navigateur, par exemple la page de
connexion. Elle sert à tous les placements et prêts de cet organisme : un livret ou un PER suit sa banque, un prêt son
organisme prêteur (indiquez-le d'abord).

Le lien **Ouvrir le site** et la flèche **↗** de Liste placements et Liste prêts ouvrent le site dans une nouvelle
fenêtre ou un nouvel onglet, selon votre navigateur. Seules les adresses en `https://` sont acceptées ; aucun
identifiant ni mot de passe n'est enregistré. Un champ vide retire le lien.

### Synthèse

En haut de la page, deux anneaux montrent la **répartition** :

- **des placements**, par type ou par organisme (valeur connue de chaque placement) ;
- **des prêts**, en capital restant dû ou en mensualités, par banque.

Survolez une part pour voir son montant et son pourcentage. Cliquez sur une part, ou sur sa ligne dans la liste, pour
voir son détail ; **← Tout** revient à l'ensemble. Au-delà de huit parts, les plus petites sont regroupées sous
« Autres ». Sous 5 %, le pourcentage n'est écrit que dans la liste.

En dessous, la page compare les types de placement et, dans chacun, les organismes : valeur, part du total, gain,
rendement. Les organismes y sont rangés par ordre alphabétique. Elle montre aussi le **rendement par mois** : cochez
jusqu'à six organismes pour choisir les courbes, et cliquez sur le titre d'une colonne pour trier le tableau (un second
clic inverse l'ordre). Les parties « Placements » et « Prêts » se replient.

![Synthèse](manuel/synthese.png)

### Compare placements

Choisissez un **type de placement** pour comparer ceux qui se ressemblent : classement par rendement, courbes d'évolution
en base 100 (six au plus, à cocher) sur tout l'historique ou sur 1, 3 ou 5 ans, valeur et capital investi, répartition.

![Comparaison](manuel/comparaison.png)

### Liste placements

Un tableau de tous les placements, rangés par organisme. Filtrez par nom, type ou organisme. L'ampoule est **verte**
quand les données sont à jour, **rouge avec un point d'exclamation** sinon.

![Liste des placements](manuel/liste-placements.png)

### La page d'un établissement

Quand une banque ou un organisme a plusieurs placements, ou plusieurs prêts, sa page les présente dans un tableau. Cliquez
sur le titre d'une colonne pour le trier ; un second clic inverse l'ordre. La ligne **Total** reste en bas. Sur un petit
écran, les titres sont regroupés au-dessus du tableau, après « Trier par : ».

### La page d'un placement

Elle présente ses totaux, ses courbes et son rendement mensuel. En bas, les **réglages** (administrateur) :

- **Type** : le range dans la bonne catégorie ;
- **Historique complet** : à cocher si les versements importés remontent à l'ouverture ;
- **Montants** : bruts ou nets d'impôts, quand l'application ne peut pas le savoir ;
- **Supprimer** : efface le placement et tout son historique.

![Page d'un placement](manuel/placement.png)

## 6. Suivre vos prêts

Un prêt est une dette : il n'entre jamais dans la valeur ni le rendement de vos placements.

**Liste prêts** les range par banque, avec l'avancement du remboursement.

![Liste des prêts](manuel/liste-prets.png)

La **page d'un prêt** montre où vous en êtes, la prochaine échéance, le coût du crédit (intérêts et assurance, payés et à
venir), les courbes et l'échéancier complet. L'administrateur peut y indiquer l'organisme prêteur ou supprimer le prêt.

![Page d'un prêt](manuel/pret.png)

Ces chiffres sont calculés d'après l'échéancier importé, à la date du jour. **Seul le tableau d'amortissement de votre
banque fait foi.**

## 7. Être prévenu des données à actualiser

La **cloche** signale un organisme dont la dernière donnée est trop ancienne.

![La cloche des notifications](manuel/notifications-cloche.png)

Le délai est de **3 mois** par défaut. Réglez-le pour chaque type de placement, de 1 à 18 mois, dans **Administration →
Notifications**. Les prêts ne sont pas concernés.

![Réglage des notifications](manuel/notifications.png)

La liste **À faire** de l'accueil suit une règle différente, qui ne dépend pas de ce réglage. Elle signale un placement
sans valeur connue, avec des opérations postérieures à sa dernière valeur, ou dont la valeur a **plus de 45 jours**. Un
placement peut donc apparaître dans « À faire » sans que la cloche sonne.

## 8. Sauvegarder, restaurer, effacer

![Page Exporter / Restaurer](manuel/exporter.png)

- **Sauvegarder mes données** télécharge un fichier JSON complet.
- **Restaurer une sauvegarde** remplace toutes les données par celles du fichier.
- **Sauvegarder un seul placement ou prêt** : en JSON, sa restauration ne remplace que lui ; en CSV, il s'ouvre dans
  Excel mais ne peut pas être restauré.
- **Voir avec des données d'exemple** ne fonctionne que sur une application vide.
- **Tout effacer** retire toutes les données et les formats enregistrés. Sauvegardez d'abord.

Sur le serveur, les fichiers d'export que vous avez envoyés sont conservés, même après « Supprimer » ou « Tout effacer ».

**Conseil :** faites une sauvegarde après vos imports du mois, et rangez-la ailleurs. Elle contient vos données en clair.

## 9. Administration

### Gestion des utilisateurs (administrateur)

Créez un compte avec un identifiant, un mot de passe d'au moins **12 caractères** et un rôle. Vous pouvez ensuite changer
le rôle ou le mot de passe d'un autre compte, ou le supprimer.

![Gestion des utilisateurs](manuel/utilisateurs.png)

### Activités (administrateur)

Le journal des connexions, des essais refusés ou bloqués et des changements de comptes. Une **connexion réussie que vous
ne reconnaissez pas** est le signal à surveiller : changez alors votre mot de passe.

![Journal des activités](manuel/activites.png)

### Mon mot de passe

Saisissez le mot de passe actuel, puis le nouveau deux fois. Vos autres sessions ouvertes sont fermées.

![Changer son mot de passe](manuel/mot-de-passe.png)

Si vous avez oublié le mot de passe administrateur, la personne qui gère le serveur peut en définir un nouveau : voir
[l'installation sur le serveur](deploy/VPS.md).

## 10. Comprendre les chiffres

| Terme | Signification |
|---|---|
| **Gain** | valeur actuelle + retraits + revenus reçus − versements (− la première valeur connue, si l'historique n'est pas complet) |
| **Capital investi net** | versements − retraits (+ la première valeur connue, si l'historique n'est pas complet) |
| **Rendement annualisé (TRI)** | taux par an qui tient compte des dates de chaque versement ; à partir de 90 jours d'historique |
| **Base 100** | évolution d'un placement parti de 100, sans l'effet des versements et retraits |
| **Net / brut** | net : impôts et prélèvements déjà déduits ; brut : avant |
| **brut/net ?** | l'information manque : précisez-la dans les réglages du placement |

Entre deux relevés éloignés, le gain est réparti régulièrement : des relevés rapprochés donnent des courbes plus justes.
La valeur d'un compte de prêts participatifs compte le capital prêté en entier, sans déduire les retards ou pertes
possibles.

## 11. En cas de problème

| Ce que vous voyez | Que faire |
|---|---|
| « aucune donnée lisible » à l'import | Vérifiez que c'est le bon export ; pour un format décrit par vous, les colonnes date, valeur et montant |
| « export incomplet » | Téléchargez les opérations depuis l'ouverture du compte |
| « il manque une période » | Le fichier doit reprendre une date déjà importée : allongez la période exportée |
| « type d'opération … inconnu » | Rien n'a été importé : signalez le libellé indiqué, il faut l'ajouter à l'application |
| Import refusé pour le PER | Les deux fichiers doivent être en `.xlsx` |
| « l'application a été mise à jour : rechargez la page » | Rechargez la page, puis réimportez |
| Un import est faux | Cliquez sur **Annuler**, ou restaurez une sauvegarde |
| « Trop d'essais » à la connexion | Attendez 5 minutes |
| Retour à l'écran de connexion | La session a expiré : reconnectez-vous |
| Un rendement affiché « — » | Moins de 90 jours d'historique, ou pas assez de données |

La version de l'application s'affiche en haut à gauche, au format « Année.Mois.Jour_Heure » : indiquez-la quand vous
signalez un problème.
