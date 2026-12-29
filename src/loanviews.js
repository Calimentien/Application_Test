// Page d'un prêt : où il en est, ce qu'il coûte et son échéancier.
import { knownBanks, nameOf } from './banks.js';
import { isOpen } from './fold.js';
import { day, esc, eur, euros, todayIso } from './format.js';
import { siteLine } from './links.js';
import { lineChart } from './linechart.js';
import { byYear, loanCurves, loanSummary } from './loans.js';
import { NO_LOAN, percent } from './loantable.js';
import { block, legend, renameLine, tileRow } from './ui.js';

const folded = (key, title, heads, rows) => `<details class="card fold" data-fold="${esc(key)}" ${isOpen(key, false) ? 'open' : ''}><summary><h2>${title}</h2></summary>
  <div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

const MONEY = ['Mensualité', 'Capital', 'Intérêts', 'Assurance', 'Restant dû'];

const insured = (s) => s.insurancePaid + s.insuranceDue > 0;

/** Ce que coûte le crédit, en cumulé. Sans assurance, seuls les intérêts sont montrés. */
function costSection(s) {
  const amount = (title, paid, due) => [title, euros(paid), '', `sur ${euros(paid + due)} au total`];
  const tiles = [amount('Intérêts payés à ce jour', s.interestPaid, s.interestDue)];
  if (insured(s)) {
    tiles.push(amount('Assurance payée à ce jour', s.insurancePaid, s.insuranceDue),
      amount('Coût du crédit à ce jour', s.interestPaid + s.insurancePaid, s.interestDue + s.insuranceDue));
  }
  const names = insured(s) ? ['Intérêts + assurance', 'Intérêts', 'Assurance'] : ['Intérêts'];
  return `${tileRow(tiles)}
    <section class="card"><h2>Coût du crédit cumulé</h2>
      <div class="legend">${legend(names)}<span class="muted">Trait plein : payé · pointillé : à venir</span></div>
      <div id="cost-chart"></div></section>`;
}

function detail(loan, s, readOnly) {
  const progress = percent(s);
  return `<h2 class="section">${esc(nameOf(loan))}</h2>
    ${tileRow([
      ['Avancement du remboursement', `${progress} %`, '', `<progress class="loan-progress" max="100" value="${progress}" aria-label="Capital remboursé : ${progress} %"></progress>${euros(s.repaid)} remboursés<br>${s.paidCount} échéances sur ${s.count}`],
      ['Capital restant dû', euros(s.remaining), '', `sur ${euros(s.borrowed)} empruntés`],
      ['Prochaine échéance', s.next ? euros(s.next[1]) : '—', '', s.next ? `le ${day(s.next[0])}` : 'prêt soldé'],
      ['Fin du prêt', day(s.end)],
    ])}
    ${costSection(s)}
    <section class="card"><h2>Capital restant dû</h2><div id="loan-chart"></div></section>
    ${folded(`annees:${loan.name}`, 'Par année', ['Année', 'Échéances', ...MONEY], byYear(loan).map((y) => [y.year, y.count,
      ...[y.payment, y.capital, y.interest, y.insurance, y.remaining].map(euros)]))}
    ${folded(`echeances:${loan.name}`, 'Toutes les échéances', ['Date', ...MONEY], loan.schedule.map(([date, ...amounts]) => [day(date), ...amounts.map(euros)]))}
    <p class="muted">Calculé à partir de l’échéancier importé, à la date du jour. Seul le tableau d’amortissement de votre banque fait foi.</p>
    ${readOnly ? (loan.organisme ? `<p class="muted">Organisme : ${esc(loan.organisme)}</p>` : '')
    : `<p><label>Organisme prêteur <input type="text" data-lender="${esc(loan.name)}" list="banks" maxlength="60" value="${esc(loan.organisme ?? '')}"></label></p>`}
    ${readOnly ? '' : `<p><button class="danger" data-remove-loan="${esc(loan.name)}">Supprimer ce prêt</button></p>`}`;
}

function drawCurves(root, loan, s, today) {
  const curves = loanCurves(loan);
  const serie = (name, key, extra) => ({ name, ...extra, points: curves.map((c) => ({ date: c.date, y: c[key] })) });
  lineChart(root.querySelector('#loan-chart'), [
    serie('Capital restant dû', 'remaining', { color: 'var(--s1)' }),
    serie('Capital remboursé ce mois', 'capital', { hidden: true }),
  ], euros, { today, axis: eur });
  const costs = insured(s)
    ? [serie('Intérêts + assurance', 'cost', { color: 'var(--s1)' }), serie('Intérêts', 'interest', { color: 'var(--s2)' }), serie('Assurance', 'insurance', { color: 'var(--s3)' })]
    : [serie('Intérêts', 'interest', { color: 'var(--s1)' })];
  lineChart(root.querySelector('#cost-chart'), costs, euros, { today, axis: eur, ahead: true, endLabels: true });
}

export function loanPage({ state, route: { name }, actions, readOnly }) {
  if (!Object.hasOwn(state.loans ?? {}, name)) return NO_LOAN;
  const loan = state.loans[name];
  const today = todayIso();
  const s = loanSummary(loan, today);
  return block(`${readOnly ? '' : renameLine('prets', loan.name, loan)}${siteLine(state.links, loan.organisme, { readOnly })}<p class="muted">Vos crédits sont suivis à part : ils n’entrent ni dans la valeur ni dans le rendement de vos placements.</p>
    ${detail(loan, s, readOnly)}
    <datalist id="banks">${knownBanks(state).map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>`, (root) => {
    drawCurves(root, loan, s, today);
    if (readOnly) return;
    root.querySelector('[data-lender]').onchange = (e) => actions.lender(name, e.target.value.trim());
    root.querySelector('[data-remove-loan]').onclick = () => actions.removeLoan(name);
  });
}
