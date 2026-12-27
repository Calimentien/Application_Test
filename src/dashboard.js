import { CATEGORIES } from './import.js';
import { analyseAll, totalSeries, totals } from './perf.js';
import { barChart, hideTip, lineChart, showTip } from './charts.js';
import { day, esc, eur, pct } from './format.js';

const MAX_LINES = 6;
const slots = new Map(); // placement → couleur, conservée tant qu'il reste affiché
let period = 0;
let touched = false;

const color = (id) => `var(--s${slots.get(id)})`;
function select(id) {
  if (slots.size >= MAX_LINES || slots.has(id)) return;
  const used = new Set(slots.values());
  for (let s = 1; s <= MAX_LINES; s++) if (!used.has(s)) { slots.set(id, s); return; }
}

const label = (p) => (p.name === p.organisme ? p.name : `${p.organisme} · ${p.name}`);
const sign = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

export function renderDashboard(root, state, actions, readOnly = false) {
  const results = analyseAll(state);
  if (!results.length) { root.innerHTML = ''; return; }
  const known = results.filter((r) => r.value !== null).sort((a, b) => b.value - a.value);
  const total = totals(results);
  const ids = new Set(results.map((r) => r.placement.id));
  for (const id of slots.keys()) if (!ids.has(id)) slots.delete(id);
  if (!touched) for (const r of known) if (r.index.length > 1) select(r.placement.id);

  const ranked = known.filter((r) => r.rate !== null).sort((a, b) => b.rate - a.rate);
  const byCategory = CATEGORIES.map((c) => ({ c, v: known.filter((r) => r.placement.category === c).reduce((s, r) => s + r.value, 0) }))
    .filter((e) => e.v > 0).sort((a, b) => b.v - a.v);

  root.innerHTML = `
    <div class="tiles">
      <div class="card"><div class="muted">Valeur totale</div><div class="tile-value">${eur(total.value)}</div></div>
      <div class="card"><div class="muted">Capital investi net</div><div class="tile-value">${eur(total.gain === null ? null : total.invested)}</div></div>
      <div class="card"><div class="muted">Gain (revenus compris)</div><div class="tile-value ${sign(total.gain)}">${eur(total.gain)}</div></div>
      <div class="card"><div class="muted">Rendement annualisé</div><div class="tile-value ${sign(total.rate)}">${pct(total.rate)}</div></div>
    </div>
    ${total.unmeasured ? `<p class="muted">${total.unmeasured} placement(s) sans historique suffisant : compté(s) dans la valeur totale, pas dans le gain.</p>` : ''}

    <section class="card"><h2>Quels placements rapportent le plus ?</h2>
      <p class="muted">Rendement annualisé (TRI), tenant compte des dates de versement. Calculé à partir de 90 jours d’historique.</p>
      ${ranked.length ? barChart(ranked.map((r) => ({
        label: label(r.placement), value: r.rate, text: pct(r.rate), color: r.rate >= 0 ? 'var(--s1)' : 'var(--s8)',
        tip: `${label(r.placement)}\n${pct(r.rate)} par an\nDu ${day(r.start)} au ${day(r.date)}`,
      }))) : '<p class="muted">Pas encore assez d’historique.</p>'}
    </section>

    <section class="card"><h2>Évolution comparée (base 100)</h2>
      <p class="muted">Performance hors effet des versements et retraits. 100 = départ. Jusqu’à ${MAX_LINES} courbes.</p>
      <select id="period" aria-label="Période">${[[0, 'Tout l’historique'], [1, '1 an'], [3, '3 ans'], [5, '5 ans']]
        .map(([v, t]) => `<option value="${v}" ${v === period ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="legend">${known.filter((r) => r.index.length > 1).map((r) => {
        const on = slots.has(r.placement.id);
        return `<label><input type="checkbox" data-id="${esc(r.placement.id)}" ${on ? 'checked' : ''} ${!on && slots.size >= MAX_LINES ? 'disabled' : ''}>
          <span class="swatch" ${on ? `style="background:${color(r.placement.id)}"` : ''}></span>${esc(label(r.placement))}</label>`;
      }).join('')}</div>
      <div id="index-chart"></div>
    </section>

    <section class="card"><h2>Valeur totale et capital investi</h2>
      <div class="legend"><label><span class="swatch" style="background:var(--s1)"></span>Valeur</label><label><span class="swatch" style="background:var(--s2)"></span>Capital investi</label></div>
      <div id="total-chart"></div>
    </section>

    <section class="card"><h2>Répartition par type</h2>
      ${barChart(byCategory.map((e) => ({
        label: e.c, value: e.v, color: 'var(--s1)',
        text: `${Math.round((e.v / total.value) * 100)} %`, tip: `${e.c}\n${eur(e.v)}`,
      })))}
    </section>

    <section class="card"><h2>Détail par placement</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Placement</th><th>Valeur</th><th>Gain</th><th>Rendement / an</th><th>Investi net</th><th>Revenus</th><th>Au</th><th>Type</th><th title="Les versements importés remontent à l’ouverture">Historique complet</th><th></th></tr></thead>
        <tbody>${results.map((r) => {
          const id = esc(r.placement.id);
          return `<tr><td>${esc(label(r.placement))}${r.pending ? ` <span class="muted" title="Opérations postérieures à la dernière valeur">⚠ valeur à actualiser</span>` : ''}</td>
            <td>${eur(r.value)}</td><td class="${sign(r.gain)}">${eur(r.gain)}</td><td class="${sign(r.rate)}">${pct(r.rate)}</td>
            <td>${eur(r.gain == null ? null : r.invested)}</td><td>${eur(r.revenue)}</td><td>${day(r.date)}</td>
            <td><select data-category="${id}" ${readOnly ? 'disabled' : ''}>${CATEGORIES.map((c) => `<option ${c === r.placement.category ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
            <td><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null || readOnly ? 'disabled' : ''} aria-label="Historique complet"></td>
            <td>${readOnly ? '' : `<button class="danger" data-remove="${id}">Supprimer</button>`}</td></tr>`;
        }).join('')}</tbody>
      </table></div>
      ${results.some((r) => r.value === null) ? '<p class="muted">« — » : aucune valeur connue. Utilisez « Saisir une valeur ».</p>' : ''}
    </section>`;

  const cutoffFrom = (latest) => (period ? `${+latest.slice(0, 4) - period}${latest.slice(4)}` : '');
  const latest = known.reduce((m, r) => (r.date > m ? r.date : m), '');
  const cutoff = latest && cutoffFrom(latest);
  const series = known.filter((r) => slots.has(r.placement.id)).map((r) => {
    const points = r.index.filter((p) => p.date >= cutoff);
    const base = points[0]?.level;
    return { name: label(r.placement), color: color(r.placement.id), points: points.map((p) => ({ date: p.date, y: (p.level / base) * 100 })) };
  }).filter((s) => s.points.length > 1);
  lineChart(root.querySelector('#index-chart'), series, (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));

  const history = totalSeries(state, results);
  lineChart(root.querySelector('#total-chart'), [
    { name: 'Valeur', color: 'var(--s1)', points: history.map((h) => ({ date: h.date, y: h.value })) },
    { name: 'Capital investi', color: 'var(--s2)', points: history.map((h) => ({ date: h.date, y: h.invested })) },
  ], eur);

  const rerender = () => renderDashboard(root, state, actions, readOnly);
  root.querySelector('#period').onchange = (e) => { period = +e.target.value; rerender(); };
  for (const box of root.querySelectorAll('[data-id]')) {
    box.onchange = () => { touched = true; if (box.checked) select(box.dataset.id); else slots.delete(box.dataset.id); rerender(); };
  }
  for (const el of root.querySelectorAll('[data-category]')) el.onchange = () => actions.update(el.dataset.category, { category: el.value });
  for (const el of root.querySelectorAll('[data-complete]')) el.onchange = () => actions.update(el.dataset.complete, { complete: el.checked });
  for (const el of root.querySelectorAll('[data-remove]')) el.onclick = () => actions.remove(el.dataset.remove);
  for (const g of root.querySelectorAll('[data-tip]')) {
    g.addEventListener('pointermove', (e) => showTip(e, g.dataset.tip));
    g.addEventListener('pointerleave', hideTip);
  }
}
