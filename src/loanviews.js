// Page « Prêts ».
import { lineChart } from './charts.js';
import { isOpen } from './fold.js';
import { day, esc, eur } from './format.js';
import { byYear, loanCurves, loanSummary } from './loans.js';

const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const tile = ([text, value, note = '']) => `<div class="card"><div class="muted">${text}</div><div class="tile-value">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;

const folded = (key, title, heads, rows) => `<details class="card fold" data-fold="${esc(key)}" ${isOpen(key, false) ? 'open' : ''}><summary><h2>${title}</h2></summary>
  <div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

const MONEY = ['Mensualité', 'Capital', 'Intérêts', 'Assurance', 'Restant dû'];

function section(loan, index, today, readOnly) {
  const s = loanSummary(loan, today);
  const progress = Math.round((s.repaid / (s.borrowed || 1)) * 100);
  return `<h2 class="section">${esc(loan.name)}</h2>
    <section class="card"><h2>Avancement du remboursement au ${day(today)}</h2>
      <div class="tile-value">${progress} %</div>
      <progress class="loan-progress" max="100" value="${progress}" aria-label="Capital remboursé : ${progress} %"></progress>
      <div class="muted">du capital remboursé · ${s.paidCount} échéance(s) passée(s) sur ${s.count} (${Math.round((s.paidCount / s.count) * 100)} %)</div></section>
    <div class="tiles">${[
      ['Capital restant dû', euros(s.remaining), `sur ${euros(s.borrowed)} empruntés`],
      ['Prochaine échéance', s.next ? euros(s.next[1]) : '—', s.next ? `le ${day(s.next[0])}` : 'prêt soldé'],
      ['Capital remboursé', euros(s.repaid)],
      ['Fin du prêt', day(s.end)],
      ['Intérêts payés', euros(s.interestPaid), `encore ${euros(s.interestDue)} à payer`],
      ['Assurance payée', euros(s.insurancePaid), `encore ${euros(s.insuranceDue)} à payer`],
    ].map(tile).join('')}</div>
    <section class="card"><h2>Capital et intérêts restant dus</h2>
      <div class="legend"><label><span class="swatch" style="background:var(--s1)"></span>Capital restant dû</label><label><span class="swatch" style="background:var(--s2)"></span>Intérêts restant dus</label></div>
      <div data-loan-chart="${index}"></div></section>
    ${folded(`annees:${loan.name}`, 'Par année', ['Année', 'Échéances', ...MONEY], byYear(loan).map((y) => [y.year, y.count,
      ...[y.payment, y.capital, y.interest, y.insurance, y.remaining].map(euros)]))}
    ${folded(`echeances:${loan.name}`, 'Toutes les échéances', ['Date', ...MONEY], loan.schedule.map(([date, ...amounts]) => [day(date), ...amounts.map(euros)]))}
    <p class="muted">Calculé à partir de l’échéancier importé, à la date du jour. Seul le tableau d’amortissement de votre banque fait foi.</p>
    ${readOnly ? '' : `<p><button class="danger" data-remove-loan="${esc(loan.name)}">Supprimer ce prêt</button></p>`}`;
}

/** Un prêt choisi dans le menu (« name »), ou tous. */
export function renderLoans(root, state, name, actions, readOnly) {
  const loans = Object.values(state.loans ?? {}).filter((l) => !name || l.name === name);
  if (!loans.length) {
    root.innerHTML = `<div class="card empty"><p>Aucun prêt pour le moment.</p>
      ${readOnly ? '' : '<p class="muted">Importez un tableau d’amortissement (Excel ou CSV) avec le bouton « + Importer » : colonnes date, capital, intérêts et capital restant dû.</p>'}</div>`;
    return;
  }
  const today = new Date().toLocaleDateString('sv-SE');
  root.innerHTML = `<p class="muted">Vos crédits sont suivis à part : ils n’entrent ni dans la valeur ni dans le rendement de vos placements.</p>
    ${loans.map((loan, i) => section(loan, i, today, readOnly)).join('')}`;
  loans.forEach((loan, i) => {
    const curves = loanCurves(loan);
    const serie = (name, key, extra) => ({ name, ...extra, points: curves.map((c) => ({ date: c.date, y: c[key] })) });
    lineChart(root.querySelector(`[data-loan-chart="${i}"]`), [
      serie('Capital restant dû', 'remaining', { color: 'var(--s1)' }),
      serie('Intérêts restant dus', 'interestDue', { color: 'var(--s2)' }),
      serie('Capital remboursé ce mois', 'capital', { hidden: true }),
    ], euros, { today, axis: eur });
  });
  for (const el of root.querySelectorAll('[data-remove-loan]')) el.onclick = () => actions.removeLoan(el.dataset.removeLoan);
}
