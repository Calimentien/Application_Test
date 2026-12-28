// Détail d'un compte de prêts : ce que son moteur a calculé.
import { isOpen } from './fold.js';
import { day, esc, euros } from './format.js';
import { tileRow } from './ui.js';

export function loanDetails({ id, details: d }) {
  if (!d) return '';
  // Certains relevés ne contiennent aucun prélèvement : ni tuile ni colonnes dans ce cas.
  const taxed = d.tax !== undefined;
  const cells = (m) => [m.capital, m.interest, ...(taxed ? [m.tax, m.interest - m.tax] : [])].map((v) => `<td>${euros(v)}</td>`).join('');
  const rows = [...d.months].reverse().map((m) => `<tr><td>${m.month.split('-').reverse().join('/')}</td>${cells(m)}</tr>`).join('');
  return `<h2 class="section">Détail des prêts au ${day(d.date)}</h2>
    ${tileRow([
      ['Capital en cours de prêt', euros(d.lent), '', `${d.openLoans} prêt(s) en cours, ${d.closedLoans} remboursé(s)`],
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
