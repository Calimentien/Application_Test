#!/usr/bin/env python3
"""Construit un classeur de synthèse (formules Excel) à partir d'un export de crowdlending.

Usage : python3 synthese.py export.xlsx synthese.xlsx
"""
import sys
import openpyxl
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.formula import ArrayFormula

ROWS = 5000      # lignes d'export acceptées
CONTRACTS = 800  # investissements affichés
HEADERS = ["Opération", "N°Contrat", "Projet", "Entreprise", "Date", "Montant", "Remarques",
           "Capital remboursé", "Intérêts remboursés", "Prélèvements fiscaux et sociaux", "Montant net"]
INTENT = '"Intention de prêt acceptée"'
EUR, PCT, DAY = '#,##0.00 €;-#,##0.00 €', '0.00%', 'dd/mm/yyyy'
TITLE = Font(name="Arial", size=14, bold=True, color="1F3864")
BOLD = Font(name="Arial", bold=True)
HEAD = Font(name="Arial", bold=True, color="FFFFFF")
FILL = PatternFill("solid", fgColor="1F3864")
NOTE = Font(name="Arial", size=9, italic=True, color="595959")


def put(ws, ref, value, fmt=None, font=None):
    c = ws[ref]
    c.value = value
    c.font = font or Font(name="Arial")
    if fmt:
        c.number_format = fmt
    return c


def header(ws, row, col, labels):
    for i, label in enumerate(labels):
        c = ws.cell(row, col + i, label)
        c.font, c.fill = HEAD, FILL
        c.alignment = Alignment(wrap_text=True, vertical="center")


def main(src, dst):
    rows = list(openpyxl.load_workbook(src, data_only=True).worksheets[0].iter_rows(values_only=True))
    if list(rows[0][:11]) != HEADERS:
        sys.exit(f"Colonnes inattendues : {rows[0]}")
    rows = [r for r in rows[1:] if r[0]]
    if len(rows) > ROWS or sum(r[0] == "Intention de prêt acceptée" for r in rows) > CONTRACTS:
        sys.exit("Export trop grand : augmentez ROWS / CONTRACTS.")

    wb = openpyxl.Workbook()
    s = wb.active
    s.title = "Synthèse"
    inv = wb.create_sheet("Investissements")
    data = wb.create_sheet("Données")
    calc = wb.create_sheet("Calculs")
    last = ROWS + 1

    header(data, 1, 1, HEADERS)
    for r, row in enumerate(rows, 2):
        for c, v in enumerate(row[:11], 1):
            data.cell(r, c, v).font = Font(name="Arial")
    for col, w in zip("ABCDEFGHIJK", [30, 24, 48, 30, 12, 11, 11, 12, 12, 14, 12]):
        data.column_dimensions[col].width = w
    data.freeze_panes = "A2"

    def rng(col):
        return f"Données!${col}$2:${col}${last}"
    OP, ID, AMT, CAP, INT, TAX = (rng(c) for c in "ABFHIJ")
    D = f"Calculs!$A$2:$A${last}"

    # Calculs : A=date, B=n° d'ordre de l'investissement, C=compteur
    header(calc, 1, 1, ["Date", "Investissement n°", "Compteur", "Capital x jours"])
    for r in range(2, last + 1):
        e = f"Données!E{r}"
        calc[f"A{r}"] = f'=IF({e}="","",IF(ISNUMBER({e}),{e},DATE(RIGHT({e},4),MID({e},4,2),LEFT({e},2))))'
        calc[f"A{r}"].number_format = DAY
        calc[f"C{r}"] = f'=N(C{r-1})+IF(Données!A{r}={INTENT},1,0)'
        calc[f"B{r}"] = f'=IF(Données!A{r}={INTENT},C{r},"")'
        calc[f"D{r}"] = (f'=IF(A{r}="",0,(IF(Données!A{r}={INTENT},-N(Données!F{r}),0)'
                         f'-N(Données!H{r}))*(Synthèse!$B$3-A{r}))')
    # Flux de trésorerie pour le TRI : G=date, H=montant (négatif = argent versé)
    header(calc, 1, 7, ["Date du flux", "Flux"])
    calc["G2"], calc["H2"] = f"=MIN({D})", -0.000001
    for r in range(3, last + 2):
        i = r - 1
        flow = f'OR(Données!A{i}="Dépôt de fonds",Données!A{i}="Retrait de fonds")'
        calc[f"G{r}"] = f'=IF({flow},A{i},Synthèse!$B$3)'
        calc[f"H{r}"] = f'=IF({flow},-Données!F{i},0)'
    end = last + 2
    calc[f"G{end}"], calc[f"H{end}"] = "=Synthèse!$B$3", "=Synthèse!$B$8"
    for r in range(2, end + 1):
        calc[f"G{r}"].number_format = DAY
    for col in "ABCDGH":
        calc.column_dimensions[col].width = 18
    calc.sheet_state = "hidden"

    # Investissements : une ligne par prêt, le plus récent en haut
    header(inv, 1, 1, ["N°Contrat", "Projet", "Entreprise", "Date", "Montant investi", "Capital remboursé",
                       "Capital restant dû", "Intérêts bruts", "Prélèvements", "Intérêts nets",
                       "Dernier remboursement", "Statut", "Alerte", "Ligne"])
    inv.row_dimensions[1].height = 30
    for r in range(2, CONTRACTS + 2):
        f = {
            "N": f'=IFERROR(MATCH({r-1},Calculs!$B$2:$B${last},0),"")',
            "A": f'=IF($N{r}="","",INDEX({ID},$N{r}))',
            "B": f'=IF($N{r}="","",INDEX({rng("C")},$N{r}))',
            "C": f'=IF($N{r}="","",INDEX({rng("D")},$N{r}))',
            "D": f'=IF($N{r}="","",INDEX({D},$N{r}))',
            "E": f'=IF($N{r}="","",-SUMIFS({AMT},{ID},A{r},{OP},{INTENT}))',
            "F": f'=IF($N{r}="","",SUMIFS({CAP},{ID},A{r}))',
            "G": f'=IF($N{r}="","",MAX(0,ROUND(E{r}-F{r},2)))',
            "H": f'=IF($N{r}="","",SUMIFS({INT},{ID},A{r}))',
            "I": f'=IF($N{r}="","",SUMIFS({TAX},{ID},A{r}))',
            "J": f'=IF($N{r}="","",H{r}-I{r})',
            "K": (f'=IF($N{r}="","",IF(COUNTIFS({ID},A{r},{OP},"Remboursement*")=0,"",'
                  f'_xlfn.MAXIFS({D},{ID},A{r},{OP},"Remboursement*")))'),
            "L": (f'=IF($N{r}="","",IF(G{r}>0,"En cours",IF(COUNTIFS({ID},A{r},{OP},'
                  f'"Remboursement anticipé total")>0,"Remboursé par anticipation","Remboursé")))'),
            "M": (f'=IF($N{r}="","",IF(L{r}<>"En cours","",IF(Synthèse!$B$3-IF(K{r}="",D{r},K{r})'
                  f'>Synthèse!$B$4,"Pas de versement récent","")))'),
        }
        for col, formula in f.items():
            fmt = DAY if col in "DK" else EUR if col in "EFGHIJ" else None
            put(inv, f"{col}{r}", formula, fmt)
    for col, w in zip("ABCDEFGHIJKLM", [24, 52, 32, 12, 14, 14, 14, 12, 13, 12, 15, 27, 24]):
        inv.column_dimensions[col].width = w
    inv.column_dimensions["N"].hidden = True
    inv.freeze_panes = "C2"
    inv.auto_filter.ref = f"A1:M{sum(r[0] == 'Intention de prêt acceptée' for r in rows) + 1}"

    L = f"Investissements!$L$2:$L${CONTRACTS+1}"
    G = f"Investissements!$G$2:$G${CONTRACTS+1}"
    put(s, "A1", "Synthèse crowdlending", font=TITLE)
    put(s, "A3", "Situation au (dernière opération)")
    put(s, "B3", f"=MAX({D})", DAY)
    put(s, "A4", "Alerte si aucun versement depuis (jours)")
    put(s, "B4", 40, font=Font(name="Arial", color="0000FF"))

    def block(row, title, items):
        header(s, row, 1, [title, ""])
        for i, (label, formula, fmt) in enumerate(items, row + 1):
            put(s, f"A{i}", label)
            put(s, f"B{i}", formula, fmt)

    def op_sum(name, col=AMT):
        return f'SUMIFS({col},{OP},"{name}")'

    block(6, "Où est mon argent ?", [
        ("Capital encore investi (restant dû)", f"=SUM({G})", EUR),                 # B7
        ("Valeur totale sur la plateforme", "=B7+B9", EUR),                          # B8
        ("dont solde disponible (non investi)", f"=SUM({AMT})", EUR),                # B9
        ("Total des dépôts", "=" + op_sum("Dépôt de fonds"), EUR),                   # B10
        ("Total des retraits", "=-" + op_sum("Retrait de fonds"), EUR),              # B11
        ("Argent personnel encore engagé (dépôts - retraits)", "=B10-B11", EUR),     # B12
        ("Gain net total (valeur - argent engagé)", "=B8-B12", EUR),                 # B13
    ])
    block(15, "Rendement", [
        ("Rendement net annualisé (TRI sur dépôts et retraits)",
         f"=XIRR(Calculs!$H$2:$H${end},Calculs!$G$2:$G${end})", PCT),                 # B16
        ("Rendement net annualisé du capital prêté",
         f"=IFERROR(B21*365/SUM(Calculs!$D$2:$D${last}),0)", PCT),                    # B17
        ("Intérêts bruts perçus", f"=SUM({INT})", EUR),                               # B18
        ("Prélèvements fiscaux et sociaux", f"=SUM({TAX})", EUR),                     # B19
        ("Taux de prélèvement moyen", "=IFERROR(B19/B18,0)", PCT),                    # B20
        ("Intérêts nets perçus", "=B18-B19", EUR),                                    # B21
        ("Bonus", "=" + op_sum("Bonus"), EUR),                                        # B22
        ("Contrôle : gain net - intérêts nets - bonus (doit être 0)", "=ROUND(B13-B21-B22,2)", EUR),
    ])
    block(25, "Investissements", [
        ("Nombre total", f'=COUNTIF({OP},{INTENT})', "0"),                            # B26
        ("En cours", f'=COUNTIF({L},"En cours")', "0"),                               # B27
        ("Terminés", "=B26-B27", "0"),                                                # B28
        ("dont remboursés par anticipation", f'=COUNTIF({L},"Remboursé par anticipation")', "0"),
        ("En cours à surveiller", f'=COUNTIF(Investissements!$M$2:$M${CONTRACTS+1},"Pas de*")', "0"),
        ("Montant total prêté", f"=-" + op_sum("Intention de prêt acceptée"), EUR),   # B31
        ("Capital déjà remboursé", f"=SUM({CAP})", EUR),                              # B32
        ("Montant moyen par investissement", "=IFERROR(B31/B26,0)", EUR),             # B33
        ("Capital restant moyen par prêt en cours", "=IFERROR(B7/B27,0)", EUR),       # B34
        ("Plus grosse exposition sur une entreprise", None, EUR),                     # B35
    ])
    n = CONTRACTS + 1
    s["B35"] = ArrayFormula("B35", f"=MAX(SUMIFS({G},Investissements!$C$2:$C${n},Investissements!$C$2:$C${n}))")
    s["B35"].number_format, s["B35"].font = EUR, Font(name="Arial")

    def period_table(row, title, label_fmt, starts, months):
        header(s, row, 4, [title, "Montant investi", "Capital remboursé", "Intérêts bruts",
                           "Prélèvements", "Intérêts nets"])
        for r, start in enumerate(starts, row + 1):
            put(s, f"D{r}", start, label_fmt)
            lo, hi = (f"DATE({start},1,1)", f"DATE({start}+1,1,1)") if months == 12 else (f"D{r}", f"EDATE(D{r},1)")
            crit = f'{D},">="&{lo},{D},"<"&{hi}'
            put(s, f"E{r}", f'=-SUMIFS({AMT},{OP},{INTENT},{crit})', EUR)
            put(s, f"F{r}", f"=SUMIFS({CAP},{crit})", EUR)
            put(s, f"G{r}", f"=SUMIFS({INT},{crit})", EUR)
            put(s, f"H{r}", f"=SUMIFS({TAX},{crit})", EUR)
            put(s, f"I{r}", f"=G{r}-H{r}", EUR)

    first_year = min(int(str(r[4])[6:10]) if isinstance(r[4], str) else r[4].year for r in rows)
    period_table(3, "Année", "0", range(first_year, first_year + 5), 12)
    months = [f"=DATE(YEAR($B$3),MONTH($B$3)-{k},1)" for k in range(11, -1, -1)]
    period_table(11, "Mois (12 derniers)", "mm/yyyy", months, 1)

    ch = BarChart()
    ch.title, ch.y_axis.title = "Intérêts nets par mois", "€"
    ch.add_data(Reference(s, min_col=9, min_row=11, max_row=23), titles_from_data=True)
    ch.set_categories(Reference(s, min_col=4, min_row=12, max_row=23))
    ch.legend, ch.roundedCorners, ch.title.overlay = None, False, False
    ch.x_axis.delete = ch.y_axis.delete = False
    ch.x_axis.number_format = "mm/yy"
    ch.width, ch.height = 22, 8
    s.add_chart(ch, "D25")

    notes = [
        "Mise à jour : effacez l'onglet Données (A2:K5001) puis collez-y le nouvel export. Cellule modifiable : B4 (bleu).",
        "TRI : le capital restant dû est compté à 100 % de sa valeur (aucune perte future supposée).",
        "Rendement du capital prêté : intérêts nets / (capital moyen en cours), sur 365 jours.",
    ]
    for i, t in enumerate(notes, 38):
        put(s, f"A{i}", t, font=NOTE)
    for col, w in zip("ABCDEFGHI", [52, 18, 3, 19, 18, 22, 15, 15, 14]):
        s.column_dimensions[col].width = w
    s.page_setup.orientation, s.page_setup.fitToHeight = "landscape", 0
    s.sheet_properties.pageSetUpPr.fitToPage = True
    wb.save(dst)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
