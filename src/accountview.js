// Détail d'un compte (prêts ou livret) : ce que son moteur a calculé.
import { foldedCard } from './fold.js';
import { day, euros } from './format.js';
import { plainTable, tileRow } from './ui.js';

/** Un compte sans prêts n'a que des intérêts ; certains relevés donnent aussi l'impôt retenu. */
function savingsDetails(d) {
  const taxed = d.tax !== undefined;
  const years = new Map(); // année → [intérêts, impôt], en centimes pour additionner sans erreur
  for (const m of d.months) {
    const [interest, tax] = years.get(m.month.slice(0, 4)) ?? [0, 0];
    years.set(m.month.slice(0, 4), [interest + Math.round(m.interest * 100), tax + Math.round((m.tax ?? 0) * 100)]);
  }
  const cells = ([interest, tax]) => (taxed ? [interest, tax, interest - tax] : [interest]).map((c) => euros(c / 100));
  return `<div class="card"><h2>Intérêts reçus : ${euros(d.interest)}${taxed ? ` bruts, ${euros(d.interest - d.tax)} nets` : ''}</h2>${
    plainTable(['Année', ...(taxed ? ['Intérêts bruts', 'Prélèvements', 'Intérêts nets'] : ['Intérêts'])], [...years].reverse().map(([year, sums]) => [year, ...cells(sums)]))}</div>`;
}

export function accountDetails({ id, details: d }) {
  if (!d) return '';
  if (d.lent === undefined) return savingsDetails(d);
  // Certains relevés ne contiennent aucun prélèvement : ni tuile ni colonnes dans ce cas.
  const taxed = d.tax !== undefined;
  const months = [...d.months].reverse().map((m) => [m.month.split('-').reverse().join('/'),
    ...[m.capital, m.interest, ...(taxed ? [m.tax, m.interest - m.tax] : [])].map(euros)]);
  return `<h2 class="section">Détail des prêts au ${day(d.date)}</h2>
    ${tileRow([
      // Un import partiel ne permet pas toujours de compter les prêts.
      ['Capital en cours de prêt', euros(d.lent), '', d.openLoans === undefined ? '' : `${d.openLoans} prêt(s) en cours, ${d.closedLoans} remboursé(s)`],
      ...(d.cash === undefined ? [] : [['Liquidités sur le compte', euros(d.cash)]]),
      ['Intérêts bruts reçus', euros(d.interest)],
      ...(taxed ? [
        ['Prélèvements fiscaux et sociaux', euros(d.tax)],
        ['Intérêts nets', euros(d.interest - d.tax), '', d.bonus ? `+ ${euros(d.bonus)} de bonus` : ''],
      ] : []),
      ['Capital remboursé', euros(d.capital)],
    ])}
    ${foldedCard(`mois:${id}`, 'Remboursements par mois', `${plainTable(['Mois', 'Capital', 'Intérêts bruts', ...(taxed ? ['Prélèvements', 'Intérêts nets'] : [])], months)}
      <p class="muted">La valeur compte le capital en cours à son montant prêté : les retards ou pertes possibles ne sont pas déduits.</p>`)}`;
}
