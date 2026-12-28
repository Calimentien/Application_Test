// Comparer des placements : classement, courbes en base 100, répartition, valeur totale.
import { barChart } from './charts.js';
import { CATEGORIES } from './import.js';
import { lineChart } from './linechart.js';
import { groupBy } from './lists.js';
import { day, esc, eur, pct } from './format.js';
import { totalSeries } from './perf.js';
import { label, latestOf } from './placementviews.js';
import { basisOf } from './taxes.js';
import { block, legend, stack } from './ui.js';

const MAX_LINES = 6;
const PERIODS = [[0, 'Tout l’historique'], [1, '1 an'], [3, '3 ans'], [5, '5 ans']];
const views = new Map(); // courbes affichées, propres à chaque page
let period = 0;
let comparedType = '';

const known = (results) => results.filter((r) => r.value !== null).sort((a, b) => b.value - a.value);
const hasCurve = (r) => r.index?.length > 1;

/** Les courbes affichées sur une page : placement → numéro de couleur. Au départ, les premières qui en ont une. */
function slotsOf(key, results) {
  if (!views.has(key)) views.set(key, { slots: new Map(), touched: false });
  const view = views.get(key);
  const ids = new Set(results.filter((r) => r.value !== null).map((r) => r.placement.id));
  for (const id of view.slots.keys()) if (!ids.has(id)) view.slots.delete(id);
  if (!view.touched) for (const r of results) if (hasCurve(r)) show(view.slots, r.placement.id);
  return view;
}

/** Chaque placement garde sa couleur tant que sa courbe reste affichée. */
function show(slots, id) {
  if (slots.size >= MAX_LINES || slots.has(id)) return;
  const used = new Set(slots.values());
  let color = 1;
  while (used.has(color)) color++;
  slots.set(id, color);
}

function ranking(results) {
  const rows = known(results).filter((r) => r.rate !== null).sort((a, b) => b.rate - a.rate).map((r) => ({
    label: label(r.placement), value: r.rate, text: `${pct(r.rate)} ${basisOf([r])}`, color: r.rate >= 0 ? 'var(--s1)' : 'var(--s8)',
    tip: `${label(r.placement)}\n${pct(r.rate)} par an (${basisOf([r])})\nDu ${day(r.start)} au ${day(r.date)}`,
  }));
  return `<section class="card"><h2>Quels placements rapportent le plus ?</h2>
    <p class="muted">Rendement annualisé (TRI), tenant compte des dates de versement. Calculé à partir de 90 jours d’historique. Net : impôts et prélèvements déduits ; brut : avant.</p>
    ${rows.length ? barChart(rows) : '<p class="muted">Pas encore assez d’historique.</p>'}</section>`;
}

/** Une case à cocher par courbe possible, avec sa couleur quand elle est affichée. */
function curveChoice({ placement }, slots) {
  const on = slots.has(placement.id);
  return `<label><input type="checkbox" data-id="${esc(placement.id)}" ${on ? 'checked' : ''} ${!on && slots.size >= MAX_LINES ? 'disabled' : ''}>
    <span class="swatch" ${on ? `style="background:var(--s${slots.get(placement.id)})"` : ''}></span>${esc(label(placement))}</label>`;
}

/** L'indice d'un placement ramené à 100 au début de la période choisie. */
function curve({ placement, index }, slots, cutoff) {
  const points = index.filter((p) => p.date >= cutoff);
  return {
    name: label(placement), color: `var(--s${slots.get(placement.id)})`,
    points: points.map((p) => ({ date: p.date, y: (p.level / points[0].level) * 100 })),
  };
}

function indexCurves(key, results, rerender) {
  const view = slotsOf(key, results);
  const { slots } = view;
  const html = `<section class="card"><h2>Évolution comparée (base 100)</h2>
    <p class="muted">Performance hors effet des versements et retraits. 100 = départ. Jusqu’à ${MAX_LINES} courbes.</p>
    <select id="period" aria-label="Période">${PERIODS.map(([v, t]) => `<option value="${v}" ${v === period ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <div class="legend">${known(results).filter(hasCurve).map((r) => curveChoice(r, slots)).join('')}</div>
    <div id="index-chart"></div></section>`;
  return block(html, (root) => {
    const latest = latestOf(results);
    const cutoff = period && latest ? `${+latest.slice(0, 4) - period}${latest.slice(4)}` : '';
    const series = results.filter((r) => slots.has(r.placement.id)).map((r) => curve(r, slots, cutoff)).filter((s) => s.points.length > 1);
    lineChart(root.querySelector('#index-chart'), series, (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));
    root.querySelector('#period').onchange = (e) => { period = +e.target.value; rerender(); };
    for (const box of root.querySelectorAll('[data-id]')) {
      box.onchange = () => {
        view.touched = true;
        if (box.checked) show(slots, box.dataset.id);
        else slots.delete(box.dataset.id);
        rerender();
      };
    }
  });
}

/** key : la page, qui retient ses courbes ; rerender : redessine la page après un choix. */
export const comparison = (key, results, rerender) => stack(ranking(results), indexCurves(key, results, rerender));

export const history = (state, results) => block(`<section class="card"><h2>Valeur et capital investi</h2>
  <div class="legend">${legend(['Valeur', 'Capital investi'])}</div><div id="total-chart"></div></section>`, (root) => {
  const points = totalSeries(state, results);
  const serie = (name, color, key) => ({ name, color, points: points.map((p) => ({ date: p.date, y: p[key] })) });
  lineChart(root.querySelector('#total-chart'), [
    serie('Valeur', 'var(--s1)', 'value'), serie('Capital investi', 'var(--s2)', 'invested'),
  ], eur);
});

const sum = (results) => results.reduce((s, r) => s + (r.value ?? 0), 0);

export function allocation(results) {
  const total = sum(results);
  return `<section class="card"><h2>Répartition entre ces placements</h2>${barChart(known(results).filter((r) => r.value > 0).map((r) => ({
    label: label(r.placement), value: r.value, color: 'var(--s1)', text: `${Math.round((r.value / total) * 100)} %`, tip: `${label(r.placement)}\n${eur(r.value)}`,
  })))}</section>`;
}

/** La comparaison porte sur un seul type à la fois : par défaut, celui qui pèse le plus. */
export function typeChoice(results, rerender) {
  const groups = groupBy(results, (r) => r.placement.category);
  const types = CATEGORIES.filter((c) => groups.has(c)).sort((a, b) => sum(groups.get(b)) - sum(groups.get(a)));
  const type = types.includes(comparedType) ? comparedType : types[0];
  const choice = block(`<section class="card"><label>Type de placement comparé <select id="compared-type">
    ${types.map((t) => `<option ${t === type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></section>`, (root) => {
    root.querySelector('#compared-type').onchange = (e) => { comparedType = e.target.value; rerender(); };
  });
  return { type, choice, own: groups.get(type) ?? [] };
}
