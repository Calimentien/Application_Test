// Rendement mensuel par organisme, et synthèse par type de placement.
import { holderOf, titleOf } from './banks.js';
import { barChart } from './charts.js';
import { MAX_LINES, bindCurveBoxes, curveBox, curveView } from './curvechoice.js';
import { monthEnd } from './dates.js';
import { isOpen } from './fold.js';
import { esc, eur, pct, sign } from './format.js';
import { CATEGORIES } from './import.js';
import { lineChart } from './linechart.js';
import { groupBy } from './lists.js';
import { averageReturn, monthlyReturns, periodGain, periodReturn } from './months.js';
import { totals } from './perf.js';
import { orgPath } from './router.js';
import { sortableTable } from './sorttable.js';
import { basisOf, rateHtml } from './taxes.js';
import { block, cardTable, stack } from './ui.js';

const YEAR = 12;
const sort = { column: 0, direction: 1 }; // tri du tableau « Rendement par mois », gardé d'une page à l'autre

/** Les chiffres d'un groupe de placements ; les mois ne sont calculés qu'une fois. */
const figuresOf = (own) => ({ own, total: totals(own), months: monthlyReturns(own), basis: basisOf(own) });

/** Les organismes présents, par ordre alphabétique, avec leurs chiffres. */
const perOrganisme = (results) => [...groupBy(results, (r) => holderOf(r.placement))]
  .map(([name, own]) => ({ name, title: titleOf(name, own.map((r) => r.placement)), ...figuresOf(own) })).sort((a, b) => a.title.localeCompare(b.title, 'fr'));

const rateCell = (rate, basis) => [rateHtml(rate, basis), sign(rate)];
const gainCell = (gain) => [eur(gain), sign(gain)];
const lastFull = (months) => months.findLast((m) => !m.partial)?.rate ?? null;

const fullPoints = ({ months }) => months.filter((m) => !m.partial).map((m) => ({ date: monthEnd(m.month), y: m.rate }));
const curveName = ({ title, basis }) => `${title} (${basis})`;

/** Les organismes cochés ; au départ, les plus gros. */
function monthlyChoice(key, list) {
  const curved = list.filter((part) => fullPoints(part).length);
  const biggest = [...curved].sort((a, b) => b.total.value - a.total.value).map((part) => part.name);
  return { curved, view: curveView(`mois:${key}`, biggest, biggest) };
}

function monthlyRow({ title, months, basis }, average) {
  const rates = [...(average ? [averageReturn(months)] : []), averageReturn(months, YEAR), lastFull(months)];
  return { keys: [title, ...rates], cells: [[esc(title)], ...rates.map((rate) => rateCell(rate, basis))] };
}

/** Courbes et moyennes du rendement de chaque mois. key : la page, qui retient ses courbes. */
export function monthlySection(results, { key, rerender, average = true }) {
  const list = perOrganisme(results);
  const { curved, view } = monthlyChoice(key, list);
  const columns = ['Organisme', ...(average ? ['Moyenne par mois'] : []), 'Moyenne sur 12 mois', 'Dernier mois'];
  return block(`<section class="card"><h2>Rendement par mois</h2>
    <p class="muted">Hors effet des versements et retraits. Net : impôts et prélèvements déduits ; brut : avant. Seuls les mois complets sont comptés. Entre deux relevés éloignés, le gain est réparti régulièrement. Cochez jusqu’à ${MAX_LINES} courbes ; cliquez sur le titre d’une colonne pour trier le tableau.</p>
    <div class="legend" id="month-choice">${curved.map((part) => curveBox(part.name, curveName(part), view.slots)).join('')}</div>
    <div id="month-chart"></div>
    <div class="table-wrap" id="month-table"></div></section>`,
  (root) => {
    const series = curved.filter((part) => view.slots.has(part.name))
      .map((part) => ({ name: curveName(part), color: `var(--s${view.slots.get(part.name)})`, points: fullPoints(part) }));
    lineChart(root.querySelector('#month-chart'), series, (v) => pct(v));
    bindCurveBoxes(root.querySelector('#month-choice'), view, rerender);
    sortableTable(root.querySelector('#month-table'), columns, list.map((part) => monthlyRow(part, average)), sort);
  });
}

/** Une ligne par type, qui replie ou déplie le détail de ses organismes. */
function typeTable(types, whole) {
  const cells = ({ own, total, months, basis }) => [
    [eur(total.value)], [`${Math.round((total.value / (whole || 1)) * 100)} %`], gainCell(total.gain),
    gainCell(periodGain(own, YEAR, months)), rateCell(total.rate, basis), rateCell(periodReturn(months, YEAR), basis),
  ];
  const rows = types.flatMap((t) => {
    const key = `type:${t.type}`;
    const open = isOpen(key, true);
    return [
      { name: `<button class="toggle" data-fold="${esc(key)}" aria-expanded="${open}">${esc(t.type)}</button>`, cells: cells(t), attrs: 'class="type"' },
      ...perOrganisme(t.own).map((part) => ({
        name: `<a href="${orgPath(part.name)}">${esc(part.title)}</a>`, cells: cells(part),
        attrs: `class="sub" data-group="${esc(key)}" ${open ? '' : 'hidden'}`,
      })),
    ];
  });
  return cardTable(['Type / organisme', 'Valeur', 'Part', 'Gain total', 'Gain sur 12 mois', 'Rendement / an (TRI)', 'Rendement sur 12 mois'], rows);
}

function typeBars(types) {
  const rated = types.filter((t) => t.total.rate !== null).sort((a, b) => b.total.rate - a.total.rate);
  return rated.length ? barChart(rated.map(({ type, basis, total: { rate } }) => ({
    label: type, value: rate, text: `${pct(rate)} ${basis}`, color: rate >= 0 ? 'var(--s1)' : 'var(--s8)', tip: `${type}\n${pct(rate)} par an (${basis})`,
  }))) : '<p class="muted">Pas encore assez d’historique.</p>';
}

/** Performance par type de placement, puis par organisme à l'intérieur de chaque type. */
export function synthesis(results, rerender) {
  const groups = groupBy(results.filter((r) => r.value !== null), (r) => r.placement.category);
  const types = CATEGORIES.filter((type) => groups.has(type)).map((type) => ({ type, ...figuresOf(groups.get(type)) }))
    .sort((a, b) => b.total.value - a.total.value);
  return stack(`<section class="card"><h2>Performance par type</h2>
      ${typeTable(types, totals(results).value)}
      <p class="muted">Net : impôts et prélèvements déduits ; brut : avant. « Gain total » : depuis le début de l’historique. Les colonnes « sur 12 mois » portent sur les douze derniers mois complets ; le rendement ignore l’effet des versements et retraits.</p></section>
    <section class="card"><h2>Rendement annualisé (TRI) par type</h2>${typeBars(types)}</section>`,
  monthlySection(results, { key: 'synthese', rerender, average: false }));
}
