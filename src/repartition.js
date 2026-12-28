// Synthèse : répartition des placements et des prêts en anneaux.
import { byBank, byOrganisme, nameOf, titleOf } from './banks.js';
import { donutCard } from './donut.js';
import { monthly, summaries } from './loantable.js';
import { block } from './ui.js';

const placementChoice = { view: 0 };
const loanChoice = { view: 0 };

function placementViews(results) {
  const rows = byOrganisme(results.filter((r) => r.value > 0), (r) => r.placement).flatMap(([name, own]) => {
    const organisme = titleOf(name, own.map((r) => r.placement));
    return own.map((r) => ({ type: r.placement.category, organisme, value: r.value }));
  });
  const view = (label, key, then) => ({ label, unit: 'placés', rows, key, then, value: 'value' });
  return rows.length ? [view('Par type', 'type', 'organisme'), view('Par organisme', 'organisme', 'type')] : null;
}

/** Un prêt remboursé n'a plus de part. */
function loanViews(state) {
  const rows = byBank(monthly(summaries(state)), (s) => s.loan).flatMap(([bank, own]) => own
    .map((s) => ({ bank, loan: nameOf(s.loan), remaining: s.remaining, payment: s.payment })));
  const view = (label, unit, value) => ({ label, unit, rows, key: 'bank', then: 'loan', value });
  return rows.some((r) => r.remaining > 0) ? [view('Capital restant dû', 'restant dû', 'remaining'), view('Mensualités', 'par mois', 'payment')] : null;
}

/** Les deux cartes côte à côte ; une seule sans placement ou sans prêt. */
export function repartition(state, results) {
  const cards = [
    ['placements', 'Répartition des placements', placementViews(results), placementChoice],
    ['prets', 'Répartition des prêts', loanViews(state), loanChoice],
  ].filter(([, , views]) => views);
  return block(`<div class="donuts">${cards.map(([id]) => `<section class="card" id="donut-${id}"></section>`).join('')}</div>`, (root) => {
    for (const [id, title, views, choice] of cards) donutCard(root.querySelector(`#donut-${id}`), title, views, choice);
  });
}
