# Conception de l'application

Les blocs, les flux d'informations et les règles qui gardent l'application rapide et simple à faire évoluer.
« Où modifier » pour un changement précis : voir [CLAUDE.md](CLAUDE.md).

## Les blocs

```mermaid
flowchart TB
  subgraph nav["Navigateur (src/)"]
    main["<b>Chef d'orchestre</b><br/>main.js · router.js · place.js · rename.js"]
    ecrans["<b>Écrans</b><br/>views.js · home.js · comparison.js<br/>synthese.js · repartition.js · placementviews.js<br/>loantable.js · loanviews.js · loanoverview.js"]
    dessin["<b>Morceaux d'écran</b><br/>ui.js · fold.js · charts.js · linechart.js<br/>donut.js · sorttable.js · menu.js · format.js"]
    calculs["<b>Calculs</b><br/>perf.js · months.js · loans.js<br/>alerts.js · taxes.js · banks.js"]
    etat["<b>État</b><br/>store.js · validate.js"]
    lecture["<b>Lecture des fichiers</b><br/>importer.js · parse.js · import.js<br/>formats/ : un moteur commun,<br/>une description par organisme"]
    acces["<b>Accès aux données</b><br/>stores.js"]
  end
  subgraph srv["Serveur du VPS (server/)"]
    app["<b>Routes et droits</b><br/>app.js · http.js"]
    comptes["<b>Comptes</b><br/>auth.js · attempts.js<br/>limiter.js · journal.js<br/>accounts.js · pages.js"]
    stock["<b>Stockage</b><br/>storage.js · files.js"]
  end
  disque[("Dossier data/<br/>un dossier par organisme")]
  main --> ecrans --> dessin
  ecrans --> calculs
  main --> etat
  main -. "au premier import" .-> lecture
  main --> acces
  acces <--> app
  app --> comptes
  app --> stock --> disque
```

Sur GitHub Pages il n'y a pas de serveur : `stores.js` enregistre dans le navigateur, le reste est identique.
Le serveur réutilise quelques modules de `src/` (menu, notifications, validation) ; l'inverse est interdit.

## Importer un fichier

```mermaid
flowchart LR
  f["Fichier<br/>Excel ou CSV"] --> l["importer.js<br/>lit les lignes"]
  l --> q{"Format ?"}
  q -- "échéancier" --> p["loans.js"]
  q -- "organisme connu" --> m["formats/<br/>description de l'organisme"]
  q -- "inconnu" --> d["dialogs.js<br/>demande les colonnes"]
  m --> r["valeurs + mouvements<br/>+ détail"]
  d --> r
  r --> s["store.js : merge<br/>fusion sans doublon"]
  p --> n["nouvel état"]
  s --> n
  n --> a["affichage"]
  n --> e["enregistrement"]
```

### Un organisme = une description

Presque tous les organismes donnent une ligne par opération. Leur fichier dans `formats/` ne contient donc que ce qui
leur est propre ; `releve.js` fait le reste (trouver les titres, lire dates et montants, refuser ce qui est inconnu,
réunir les périodes, compter les prêts) :

```js
export const loanch = releve({
  organisme: 'Loanch', category: 'Crowdlending', taxes: 'brut',
  columns: { date: 'date', amount: 'amount', type: 'transaction_type', loan: 'investment_id', number: 'loan_id' },
  codes: { deposit: 'V', withdrawal: 'R', 'placed investment': 'I', 'paid principal': 'C', 'paid interest': 'T', bonus: 'B' },
});
```

| Code | Effet sur le compte |
|---|---|
| `V`, `R` | versement, retrait |
| `I`, `C` | argent placé dans un prêt, capital récupéré |
| `T`, `X` | intérêts, impôt retenu |
| `B`, `F` | prime, frais |
| `P` | remboursement dont l'export ne dit pas la part de capital (Hive5) |
| `''` | ligne sans effet |

`replay` (`compte.js`) rejoue ces codes jour par jour ; la valeur du compte est la somme des liquidités et du capital prêté.
Quand un code par type d'opération ne suffit pas, `moves` décide ligne par ligne (frais à part, montant brut et retenue…).

Quelques exports ne sont pas de cette forme et gardent leur propre lecture, avec le même lecteur de tableau (`table`) :
La Première Brique, le livret et les deux fichiers du PER et de l'assurance vie BoursoBank.

Les opérations déjà importées sont enregistrées en totaux par jour. Ne pas changer `detailed` d'un organisme déjà en
service : l'import suivant compterait ses versements deux fois.

## Afficher une page

```mermaid
flowchart LR
  h["Adresse<br/>#/synthese"] --> r["router.js"] --> v["views.js<br/>table des pages"]
  e["État"] --> c["analyseAll<br/>calculé une fois par état"] --> v
  v --> b["morceaux d'écran<br/>html + draw"]
  b --> i["1. insertion du HTML"] --> t["2. tracé des courbes<br/>et des boutons"]
```

### Les morceaux d'écran communs

| Besoin | Où |
|---|---|
| Tableau simple ; tableau qui devient une liste de cartes sur téléphone | `plainTable`, `cardTable` (`ui.js`) |
| Tableau triable, simple ou en cartes | `sorttable.js` |
| Lignes regroupées sous un titre repliable | `foldGroup` (`fold.js`) |
| Liste avec ses filtres | `filteredCard` (`fold.js`) |
| Grande partie de page, carte repliée | `part`, `foldedCard` (`fold.js`) |
| Liste déroulante, banques proposées | `options`, `bankList` (`ui.js`) |
| Placements par organisme, avec le nom à afficher | `byOrganisme` (`banks.js`) |
| Barres de rendement | `rateChart` (`charts.js`) |

## Enregistrer sur le serveur

```mermaid
sequenceDiagram
  participant N as Navigateur
  participant S as app.js
  participant D as storage.js
  N->>S: PUT /api/state (révision + état)
  S->>S: session, rôle, validation champ par champ
  S->>D: révision actuelle ?
  alt révision identique
    S->>D: écrit seulement les organismes modifiés
    D-->>N: nouvelle révision
  else modifié dans un autre onglet
    S-->>N: 409, l'application recharge les données
  end
```

## Les données

| Élément | Contenu |
|---|---|
| `placements` | par identifiant « organisme\|nom » : organisme, nom, type, et le détail calculé à l'import |
| `values` | une valeur par placement et par date, triées par date |
| `flows` | versements, retraits et revenus, triés par date |
| `loans` | par nom : organisme prêteur et échéances |
| `profiles` | description des formats inconnus, donnée une fois par l'utilisateur |
| `links` | site Internet (https) de chaque organisme, sous le nom qui l'affiche (banque ou prêteur) |
| `delays`, `imports` | délais des notifications, historique des fichiers |

Un import qui recalcule tout son historique à chaque import (livret, Maclear) pose `rewrites` dans son détail :
`merge` remplace alors les relevés et les mouvements de ce compte.

## Règles à respecter

1. **Un état n'est jamais modifié.** Chaque fonction de `store.js` en renvoie un nouveau, qui partage ce qui n'a pas
   changé. C'est ce qui permet de garder les calculs (`memo`) et rend « Annuler » presque gratuit.
2. **Un seul passage sur les données.** Les listes sont triées par date : avancer avec un indice, ou chercher avec
   `lastIndexAt`. Pas de `filter` ni de `find` sur toute la liste à l'intérieur d'une boucle.
3. **Une chose ne s'écrit qu'une fois.** Avant d'écrire un tableau, une liste ou un filtre, voir « Les morceaux d'écran
   communs » ci-dessous ; avant d'écrire un moteur d'import, essayer `releve()`.
4. **Un écran est un « block »** (`ui.js`) : son HTML, et ce qu'il reste à tracer ou à brancher une fois affiché.
   Lire une taille à l'écran pendant le dessin oblige le navigateur à tout recalculer : utiliser `width()`.
5. **Le lecteur de fichiers reste à part.** Ne pas importer `importer.js` ailleurs que dans le `import()` de `main.js`.
6. **Pas de réponse compressée avec un jeton** (pages du compte) ; pas de cache pour ce qui contient des données.

`npm test` refuse les dépendances en boucle, les fichiers de plus de 250 lignes et les fonctions de plus de
15 chemins possibles.

## Les contrôles

| Fichier | Ce qu'il protège |
|---|---|
| `tests/formats.test.js` | Les imports : un export inventé par organisme, dans un tableau ; les refus communs sont vérifiés pour tous |
| `tests/app.test.js` | Calculs, fusion des données, prêts, renommage, notifications |
| `tests/securite.test.js` | Le serveur : droits, sessions, données falsifiées, journal, stockage |
| `tests/architecture.test.js` | Boucles, taille des fichiers, complexité |
| `audit/interface.test.js` | Les écrans et les principaux parcours, dans un vrai navigateur |

Un comportement se vérifie à un seul endroit : un calcul dans `tests/`, un parcours dans l'audit.

## Simplification de décembre 2026

| | Avant | Après |
|---|---|---|
| Lecture des organismes (`src/formats/`) | 1 181 lignes | 776 lignes |
| Un nouvel organisme « une ligne par opération » | 25 à 70 lignes | 10 à 50 lignes |
| Code (`src/` et `server/`) | 5 250 lignes | 4 833 lignes |
| Tests et audit | 2 108 lignes, 160 essais | 1 679 lignes, 143 essais |

## Mesures de vitesse de décembre 2026

Avant et après une réécriture précédente, avec les mêmes données fictives (3 300 valeurs, 8 100 opérations de prêts, 5 crédits),
processeur ralenti quatre fois pour imiter un téléphone. Ordres de grandeur : ils varient d'un essai à l'autre.

| Mesure | Avant | Après |
|---|---|---|
| Téléchargé à chaque ouverture | 725 Ko | 74 Ko |
| Page « Synthèse » | 210 à 250 ms | 45 ms |
| Page « Compare placements » | 90 à 115 ms | 47 ms |
| Page d'un organisme | 70 à 115 ms | 28 à 39 ms |
| « Accueil » et « Liste placements » | 45 ms | 20 ms |
| Mémoire retenue par « Annuler » | 1,2 Mo | 0,4 Mo |
| Mémoire au repos dans le navigateur | 2,5 Mo | 2,6 Mo |
| Écrit sur le disque pour une saisie | 919 Ko | 27 Ko |
| Fonction la plus complexe (chemins possibles) | 31 | 14 |
