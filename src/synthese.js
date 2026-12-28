// Rendement mensuel par organisme, et synthèse par type de placement.
import { barChart, lineChart } from './charts.js';
import { isOpen } from './fold.js';
import { esc, eur, pct } from './format.js';
import { CATEGORIES } from './import.js';
import { averageReturn, monthlyReturns, periodGain, periodReturn, totals } from './perf.js';
import { basisOf, rateHtml } from './taxes.js';

const MAX_LINES = 6;
const sign = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

/** Les organismes présents, du plus gros encours au plus petit, avec leurs rendements mensuels. */
function byOrganisme(results) {
  const names = [...new Set(results.map((r) => r.placement.organisme))];
  return names.map((name) => {
    const own = results.filter((r) => r.placement.organisme === name);
    return { name, value: totals(own).value, months: monthlyReturns(own), basis: basisOf(own) };
  }).sort((a, b) => b.value - a.value);
}

const table = (columns, rows) => `<div class="table-wrap"><table class="cards">
  <thead><tr>${columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(({ name, cells, attrs = '' }) => `<tr ${attrs}><td>${name}</td>${cells.map(([text, tone = ''], i) =>
    `<td data-label="${columns[i + 1]}" class="${tone}">${text}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

const rateCell = (rate, basis) => [rateHtml(rate, basis), sign(rate)];
const gainCell = (gain) => [eur(gain), sign(gain)];

/** Courbes et moyennes ; drawMonthly() trace ensuite le graphique. */
export function monthlySection(results, { average = true } = {}) {
  const list = byOrganisme(results);
  const rows = list.map(({ name, months, basis }) => ({
    name: esc(name),
    cells: [...(average ? [rateCell(averageReturn(months), basis)] : []), rateCell(averageReturn(months, 12), basis), rateCell(months.filter((m) => !m.partial).at(-1)?.rate ?? null, basis)],
  }));
  return `<section class="card"><h2>Rendement par mois</h2>
    <p class="muted">Hors effet des versements et retraits. Net : impôts et prélèvements déduits ; brut : avant. Seuls les mois complets sont comptés${list.length > MAX_LINES ? ` ; les ${MAX_LINES} plus gros organismes sont tracés` : ''}. Entre deux relevés éloignés, le gain est réparti régulièrement.</p>
    <div class="legend">${list.slice(0, MAX_LINES).map(({ name, basis }, i) => `<label><span class="swatch" style="background:var(--s${i + 1})"></span>${esc(name)} (${basis})</label>`).join('')}</div>
    <div id="month-chart"></div>
    ${table(['Organisme', ...(average ? ['Moyenne par mois'] : []), 'Moyenne sur 12 mois', 'Dernier mois'], rows)}</section>`;
}

const lastDay = (month) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).toISOString().slice(0, 10);

export function drawMonthly(root, results) {
  const container = root.querySelector('#month-chart');
  if (!container) return;
  const series = byOrganisme(results).slice(0, MAX_LINES).map(({ name, months, basis }, i) => ({
    name: `${name} (${basis})`, color: `var(--s${i + 1})`,
    points: months.filter((m) => !m.partial).map((m) => ({ date: lastDay(m.month), y: m.rate })),
  })).filter((s) => s.points.length);
  lineChart(container, series, (v) => pct(v));
}

/** Performance par type de placement, puis par organisme à l'intérieur de chaque type. */
export function synthesis(results) {
  const types = CATEGORIES.map((type) => ({ type, own: results.filter((r) => r.placement.category === type && r.value !== null) }))
    .filter((t) => t.own.length)
    .map((t) => ({ ...t, total: totals(t.own) }))
    .sort((a, b) => b.total.value - a.total.value);
  const all = totals(results);
  const cells = (own, total) => [[eur(total.value)], [`${Math.round((total.value / (all.value || 1)) * 100)} %`],
    [eur(total.gain), sign(total.gain)], gainCell(periodGain(own, 12)), rateCell(total.rate, basisOf(own)), rateCell(periodReturn(monthlyReturns(own), 12), basisOf(own))];
  // Une ligne par type, qui replie ou déplie le détail de ses organismes.
  const rows = types.flatMap(({ type, own, total }) => {
    const key = `type:${type}`;
    const open = isOpen(key, true);
    return [
      { name: `<button class="toggle" data-fold="${esc(key)}" aria-expanded="${open}">${esc(type)}</button>`, cells: cells(own, total), attrs: 'class="type"' },
      ...byOrganisme(own).map(({ name }) => {
        const part = own.filter((r) => r.placement.organisme === name);
        return {
          name: `<a href="#/organisme/${encodeURIComponent(name)}">${esc(name)}</a>`, cells: cells(part, totals(part)),
          attrs: `class="sub" data-group="${esc(key)}" ${open ? '' : 'hidden'}`,
        };
      }),
    ];
  });
  const rated = types.filter((t) => t.total.rate !== null).sort((a, b) => b.total.rate - a.total.rate);
  return `<section class="card"><h2>Performance par type</h2>
      ${table(['Type / organisme', 'Valeur', 'Part', 'Gain total', 'Gain sur 12 mois', 'Rendement / an (TRI)', 'Rendement sur 12 mois'], rows)}
      <p class="muted">Net : impôts et prélèvements déduits ; brut : avant. « Gain total » : depuis le début de l’historique. Les colonnes « sur 12 mois » portent sur les douze derniers mois complets ; le rendement ignore l’effet des versements et retraits.</p></section>
    <section class="card"><h2>Rendement annualisé (TRI) par type</h2>
      ${rated.length ? barChart(rated.map(({ type, own, total }) => ({
        label: type, value: total.rate, text: `${pct(total.rate)} ${basisOf(own)}`, color: total.rate >= 0 ? 'var(--s1)' : 'var(--s8)', tip: `${type}\n${pct(total.rate)} par an (${basisOf(own)})`,
      }))) : '<p class="muted">Pas encore assez d’historique.</p>'}</section>
    ${monthlySection(results, { average: false })}`;
}
