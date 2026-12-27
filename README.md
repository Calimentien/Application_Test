# Application_Test

## Synthèse crowdlending

`synthese.py` transforme l'export des opérations d'une plateforme de crowdlending en un classeur
Excel de synthèse : rendement net (TRI), investissements en cours et terminés, capital restant dû,
intérêts et prélèvements par année et par mois, prêts à surveiller.

```bash
pip install openpyxl
```

```bash
python3 synthese.py export.xlsx synthese.xlsx
```

Les fichiers Excel contiennent des données personnelles et sont exclus du dépôt.
