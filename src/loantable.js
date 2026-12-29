// Tableaux de prêts : « Liste prêts », page d'une banque et synthèse.
import { bulb } from './alerts.js';
import { byBank, nameOf } from './banks.js';
import { bindFilters, isOpen } from './fold.js';
import { day, esc, euros, todayIso } from './format.js';
import { normalize } from './import.js';
import { withSite } from './links.js';
import { insuranceIncluded, loanSummary } from './loans.js';
import { loanPath } from './router.js';
import { block, cardTable, emptyCard, tileRow } from './ui.js';

export const summaries = (state) => Object.values(state.loans ?? {}).map((loan) => ({ loan, ...loanSummary(loan, todayIso()) })).sort((a, b) => b.remaining - a.remaining);
export const percent = (s) => Math.round((s.repaid / (s.borrowed || 1)) * 100);
export const NO_LOAN = emptyCard('Aucun prêt pour le moment.');

/** Ce qui se paie chaque mois, d'après la prochaine échéance. */
export const monthly = (list) => list.map((s) => ({
  ...s, payment: s.next?.[1] ?? 0, premium: s.next?.[4] ?? 0, included: s.next ? insuranceIncluded(s.next) : true,
}));

export function totalOf(rows) {
  const sum = (key) => rows.reduce((t, s) => t + s[key], 0);
  return { borrowed: sum('borrowed'), remaining: sum('remaining'), repaid: sum('repaid'), interestDue: sum('interestDue'),
    payment: sum('payment'), premium: sum('premium'), included: null, end: rows.reduce((m, s) => (s.end > m ? s.end : m), '') };
}

/** La colonne de l'assurance dit si elle est comprise dans la mensualité. */
function insuranceColumn(rows) {
  // Même situation pour tous les prêts assurés : le titre de la colonne suffit. Sinon chaque ligne le précise.
  const cases = new Set(rows.filter((s) => s.premium).map((s) => s.included));
  const mixed = cases.size > 1;
  return {
    mixed, included: !cases.has(false),
    title: mixed ? 'Assurance / mois' : cases.has(false) ? 'Assurance en plus' : 'dont assurance',
    text: (s) => (s.premium ? `${euros(s.premium)}${mixed && s.included !== null ? ` (${s.included ? 'incluse' : 'en plus'})` : ''}` : '—'),
  };
}

const loanLink = (s) => `<a href="${loanPath(s.loan.name)}">${esc(nameOf(s.loan))}</a>`;
const paymentText = (s) => (s.payment ? euros(s.payment) : '—');
/** La part du capital remboursé, en jauge et en chiffres. */
const progress = (s) => {
  const value = percent(s);
  return `<span><progress class="loan-progress inline" max="100" value="${value}" aria-label="Capital remboursé : ${value} %"></progress>${value} %</span>`;
};
const totalLine = (line, total) => ({ attrs: 'class="total"', ...line('Total', total) });

/** Liste des prêts ; « grouped » : une ligne par banque avec ses totaux, ses prêts repliables en dessous. */
export function loanTable(list, { grouped = false, links } = {}) {
  const rows = monthly(list);
  const insurance = insuranceColumn(rows);
  const line = (name, s) => ({
    name,
    cells: [euros(s.borrowed), euros(s.remaining), progress(s), paymentText(s), insurance.text(s), euros(s.interestDue), day(s.end)].map((v) => [v]),
  });
  const under = (s) => (s.loan.organisme ? `<div class="muted">${esc(s.loan.organisme)}</div>` : '');
  const lines = grouped ? byBank(rows, (s) => s.loan).flatMap(([bank, own]) => {
    const key = `banque:${bank}`;
    const open = isOpen(key, true);
    return [{ attrs: 'class="type"', ...line(withSite(`<button class="toggle" data-fold="${esc(key)}" aria-expanded="${open}">${esc(bank)} (${own.length})</button>`, links, bank), totalOf(own)) },
      ...own.map((s) => ({ attrs: `class="in-bank" data-group="${esc(key)}" ${open ? '' : 'hidden'}`, lead: bulb(false), ...line(loanLink(s), s) }))];
  }) : rows.map((s) => line(`${loanLink(s)}${under(s)}`, s));
  if (rows.length > 1) lines.push(totalLine(line, totalOf(rows)));
  return cardTable(['Prêt', 'Emprunté', 'Restant dû', 'Avancement', 'Mensualité', insurance.title, 'Intérêts à payer', 'Fin'], lines, { lead: grouped && 'État', className: 'loans' });
}

/** Page d'une banque : ses totaux, puis un prêt par ligne. */
export function bankPage(state, bank) {
  const rows = monthly(byBank(summaries(state), (s) => s.loan).find(([name]) => name === bank)?.[1] ?? []);
  if (!rows.length) return NO_LOAN;
  const total = totalOf(rows);
  const insurance = insuranceColumn(rows);
  const insured = insurance.mixed ? 'assurance' : insurance.included ? 'dont assurance' : 'assurance en plus';
  const line = (name, s) => ({ name, cells: [paymentText(s), insurance.text(s), euros(s.remaining), progress(s), day(s.end)].map((v) => [v]) });
  const lines = rows.map((s) => ({ lead: bulb(false), ...line(loanLink(s), s) }));
  if (rows.length > 1) lines.push(totalLine(line, total));
  return `${tileRow([
    ['Capital restant dû', euros(total.remaining), '', `sur ${euros(total.borrowed)} empruntés`],
    ['Mensualités par mois', euros(total.payment), '', total.premium ? `${insured} : ${euros(total.premium)}` : ''],
    ['Intérêts restant à payer', euros(total.interestDue)],
    [rows.length > 1 ? 'Fin du dernier prêt' : 'Fin du prêt', day(total.end)],
  ])}
    <section class="card"><h2>Mes prêts dans cette banque</h2>
      ${cardTable(['Prêt', 'Mensualité', insurance.title, 'Restant dû', 'Avancement', 'Fin'], lines, { lead: 'État' })}
      <p class="muted">Ouvrez un prêt pour voir son échéancier, ses courbes et le coût du crédit.</p></section>`;
}

const filters = { text: '', loan: '' };
const matching = (list) => list.filter((s) => (!filters.loan || s.loan.name === filters.loan)
  && normalize(nameOf(s.loan)).includes(normalize(filters.text)));

/** « Liste prêts » : mêmes filtres que « Liste placements ». */
export function loanList({ state, readOnly }) {
  const list = summaries(state);
  if (!list.length) {
    return `<div class="card empty"><p>Aucun prêt pour le moment.</p>
      ${readOnly ? '' : '<p class="muted">Importez un tableau d’amortissement (Excel ou CSV) avec le bouton « + Importer » : colonnes date, capital, intérêts et capital restant dû.</p>'}</div>`;
  }
  const loans = list.map((s) => s.loan).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'fr'));
  if (!loans.some((l) => l.name === filters.loan)) filters.loan = '';
  const table = () => (matching(list).length ? loanTable(matching(list), { grouped: true, links: state.links }) : '<p class="muted">Aucun prêt ne correspond.</p>');
  return block(`<section class="card">
    <div class="filters"><input type="text" id="p-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      <select id="p-loan" aria-label="Tous les prêts"><option value="">Tous les prêts</option>
        ${loans.map((l) => `<option value="${esc(l.name)}" ${l.name === filters.loan ? 'selected' : ''}>${esc(nameOf(l))}${l.organisme ? ` (${esc(l.organisme)})` : ''}</option>`).join('')}</select></div>
    <div id="loan-rows">${table()}</div>
    <p class="muted">${bulb(false)} à jour : un prêt suit son échéancier, il n’a pas de données à renouveler.</p>
    <p class="muted">Cliquez sur une banque pour replier ses prêts. Ouvrez un prêt pour voir son détail, indiquer son organisme ou le supprimer.</p></section>`, (root) => bindFilters(root, 'p', filters, '#loan-rows', table));
}
