// Vue d'ensemble des prêts : leur partie de l'accueil, de la synthèse et de la comparaison.
import { byBank, nameOf } from './banks.js';
import { barChart } from './charts.js';
import { MAX_LINES } from './curvechoice.js';
import { day, esc, eur, todayIso } from './format.js';
import { lineChart } from './linechart.js';
import { loanRate } from './loans.js';
import { NO_LOAN, loanTable, monthly, percent, summaries, totalOf } from './loantable.js';
import { bankPath } from './router.js';
import { block, legend, projectCard, tileRow } from './ui.js';

/** Pour l'accueil : les vignettes des prêts et une carte par banque, ou null sans prêt. */
export function loanHome(state) {
  const rows = monthly(summaries(state));
  if (!rows.length) return null;
  const total = totalOf(rows);
  const tiles = tileRow([
    ['Capital restant dû', eur(total.remaining), '', `sur ${eur(total.borrowed)} empruntés`],
    ['Mensualités par mois', eur(total.payment)],
    ['Intérêts restant à payer', eur(total.interestDue)],
    ['Capital remboursé', `${percent(total)} %`, '', `${eur(total.repaid)} remboursés`],
  ]);
  const cards = byBank(rows, (s) => s.loan).map(([bank, own]) => {
    const sum = totalOf(own);
    return projectCard(bankPath(bank), bank, `${own.length} prêt(s) · fin le ${day(sum.end)}`, eur(sum.remaining),
      `<span>${sum.payment ? `${eur(sum.payment)} par mois · ` : ''}${percent(sum)} % remboursé</span>`);
  }).join('');
  return { tiles, cards };
}

/** Partie « Prêts » de la synthèse. */
export function loanSynthesis(state) {
  const list = summaries(state);
  return list.length ? `<section class="card"><h2>Situation des prêts au ${day(todayIso())}</h2>${loanTable(list)}</section>` : NO_LOAN;
}

/** Partie « Prêts » de la comparaison. */
export function loanComparison(state) {
  const list = summaries(state);
  if (!list.length) return NO_LOAN;
  const bars = (title, note, value, text) => `<section class="card"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}${barChart(list
    .map((s) => ({ s, v: value(s) })).filter((r) => r.v !== null).sort((a, b) => b.v - a.v)
    .map(({ s, v }) => ({ label: nameOf(s.loan), value: v, text: text(v, s), color: 'var(--s1)', tip: `${nameOf(s.loan)}\n${text(v, s)}` })))}</section>`;
  const curves = list.slice(0, MAX_LINES);
  return block(`${bars('Avancement du remboursement', 'Part du capital remboursé à ce jour.', (s) => s.repaid / (s.borrowed || 1), (v) => `${Math.round(v * 100)} %`)}
    ${bars('Taux annuel estimé', 'Déduit des intérêts de l’échéancier, assurance non comprise.', (s) => loanRate(s.loan), (v) => `${(v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`)}
    ${bars('Coût total du crédit', 'Intérêts et assurance, payés et à payer.', (s) => s.interestPaid + s.interestDue + s.insurancePaid + s.insuranceDue, (v) => eur(v))}
    <section class="card"><h2>Évolution du capital restant dû</h2>
      <div class="legend">${legend(curves.map((s) => esc(nameOf(s.loan))))}</div>
      <div id="loans-chart"></div></section>`, (root) => {
    lineChart(root.querySelector('#loans-chart'), curves.map((s, i) => ({
      name: nameOf(s.loan), color: `var(--s${i + 1})`, points: s.loan.schedule.map((r) => ({ date: r[0], y: r[5] })),
    })), eur, { today: todayIso() });
  });
}
