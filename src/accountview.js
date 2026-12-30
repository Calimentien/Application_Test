// Détail d'un compte (prêts ou livret) : ce que son moteur a calculé.
import { isOpen } from './fold.js';
import { day, esc, euros } from './format.js';
import { tileRow } from './ui.js';

/** Un compte sans prêts n'a que des intérêts ; certains relevés donnent aussi l'impôt retenu. */
function savingsDetails(d) {
  const taxed = d.tax !== undefined;
  const years = new Map(); // année → [intérêts, impôt], en centimes pour additionner sans erreur
  for (const m of d.months) {
    const [interest, tax] = years.get(m.month.slice(0, 4)) ?? [0, 0];
    years.set(m.month.slice(0, 4), [interest + Math.round(m.interest * 100), tax + Math.round((m.tax ?? 0) * 100)]);
  }
  const cells = ([interest, tax]) => (taxed ? [interest, tax, interest - tax] : [interest]).map((c) => `<td>${euros(c / 100)}</td>`).join('');
  return `<div class="card"><h2>Intérêts reçus : ${euros(d.interest)}${taxed ? ` bruts, ${euros(d.interest - d.tax)} nets` : ''}</h2><div class="table-wrap"><table>
    <thead><tr><th>Année</th>${taxed ? '<th>Intérêts bruts</th><th>Prélèvements</th><th>Intérêts nets</th>' : '<th>Intérêts</th>'}</tr></thead>
    <tbody>${[...years].reverse().map(([year, sums]) => `<tr><td>${year}</td>${cells(sums)}</tr>`).join('')}</tbody></table></div></div>`;
}

export function accountDetails({ id, details: d }) {
  if (!d) return '';
  if (d.lent === undefined) return savingsDetails(d);
  // Certains relevés ne contiennent aucun prélèvement : ni tuile ni colonnes dans ce cas.
  const taxed = d.tax !== undefined;
  const cells = (m) => [m.capital, m.interest, ...(taxed ? [m.tax, m.interest - m.tax] : [])].map((v) => `<td>${euros(v)}</td>`).join('');
  const rows = [...d.months].reverse().map((m) => `<tr><td>${m.month.split('-').reverse().join('/')}</td>${cells(m)}</tr>`).join('');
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
    <details class="card fold" data-fold="mois:${esc(id)}" ${isOpen(`mois:${id}`, false) ? 'open' : ''}><summary><h2>Remboursements par mois</h2></summary><div class="table-wrap"><table>
      <thead><tr><th>Mois</th><th>Capital</th><th>Intérêts bruts</th>${taxed ? '<th>Prélèvements</th><th>Intérêts nets</th>' : ''}</tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">La valeur compte le capital en cours à son montant prêté : les retards ou pertes possibles ne sont pas déduits.</p></details>`;
}
