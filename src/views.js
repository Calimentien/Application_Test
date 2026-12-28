// Les pages de l'application : accueil, comparaison, placements, organismes.
import { CATEGORIES } from './import.js';
import { lastDataOf, staleData } from './alerts.js';
import { analyseAll, days, totalSeries, totals } from './perf.js';
import { barChart, hideTip, lineChart, showTip } from './charts.js';
import { day, esc, eur, pct, sign, todayIso } from './format.js';
import { accountDetails } from './accountview.js';
import { bindPlacementFilters, label, latestOf, placementList, placementSettings, placementTable } from './placementviews.js';
import { orgPath } from './router.js';
import { legend, tileRow } from './ui.js';
import { bindFolds, isOpen } from './fold.js';
import { loanComparison, loanCurveChart, loanHome, loanSynthesis } from './loanviews.js';
import { basisOf } from './taxes.js';
import { drawMonthly, monthlySection, synthesis } from './synthese.js';

const MAX_LINES = 6;
const STALE_DAYS = 45;
const views = new Map(); // réglages des courbes, propres à chaque page
let period = 0;
let comparedType = '';

export const organismesOf = (state) => [...new Set(Object.values(state.placements).map((p) => p.organisme))].sort((a, b) => a.localeCompare(b, 'fr'));

const sum = (list) => list.reduce((s, r) => s + (r.value ?? 0), 0);

const lastData = (state, name) => { const date = lastDataOf(state, name); return date ? `dernière donnée : ${day(date)}` : 'aucune donnée'; };

/** Pour la page d'import : jusqu'où va chaque organisme. */
export const lastDataList = (state) => organismesOf(state)
  .map((name) => `<li><a href="${orgPath(name)}">${esc(name)}</a> — ${lastData(state, name)}</li>`).join('');

const RATE_NOTE = {
  net: 'Net : impôts et prélèvements déduits',
  brut: 'Brut : avant impôts et prélèvements',
  'brut + net': 'Mélange de placements bruts et nets d’impôts',
  'brut/net ?': 'Brut ou net d’impôts : non précisé pour tous',
};

const tiles = (results, total = totals(results)) => `${tileRow([
  ['Valeur totale', eur(total.value)],
  ['Capital investi net', eur(total.gain === null ? null : total.invested)],
  ['Gain (revenus compris)', eur(total.gain), sign(total.gain)],
  ['Rendement annualisé', pct(total.rate), sign(total.rate), total.rate === null ? '' : RATE_NOTE[basisOf(results)]],
])}
  ${total.unmeasured ? `<p class="muted">${total.unmeasured} placement(s) sans historique suffisant : compté(s) dans la valeur totale, pas dans le gain.</p>` : ''}`;

/* ---------- Accueil ---------- */

function home(state, results, { readOnly, user }) {
  const greeting = `<p class="greeting">Bonjour${user ? ` ${esc(user)}` : ''}</p>`;
  const loans = loanHome(state);
  if (!results.length && !loans) {
    return `${greeting}<div class="card empty"><h2>Bienvenue</h2><p>Aucun placement pour le moment.</p>
      ${readOnly ? '' : '<p><a class="button primary" href="#/import">Importer un premier fichier</a> <a class="button" href="#/donnees">Voir des données d’exemple</a></p>'}</div>`;
  }
  const projects = organismesOf(state).map((name) => {
    const own = results.filter((r) => r.placement.organisme === name);
    const total = totals(own.filter((r) => r.value !== null));
    return `<a class="card project" href="${orgPath(name)}">
      <span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span>
      <strong>${esc(name)}</strong>
      <span class="muted">${own.length} placement(s) · ${lastData(state, name)}</span>
      <span class="tile-value">${eur(total.value)}</span>
      <span class="${sign(total.rate)}">${pct(total.rate)} par an${total.rate === null ? '' : ` (${basisOf(own)})`}</span></a>`;
  }).join('');

  const today = todayIso();
  const todo = results.flatMap((r) => {
    const link = `<a href="${orgPath(r.placement.organisme)}">${esc(label(r.placement))}</a>`;
    if (r.value === null) return [`${link} : aucune valeur connue.`];
    if (r.pending) return [`${link} : des opérations sont postérieures à la dernière valeur.`];
    const age = days(r.date, today);
    return age > STALE_DAYS ? [`${link} : dernière valeur il y a ${age} jours.`] : [];
  });
  const activity = [...(state.imports ?? [])].reverse().slice(0, 6)
    .map((i) => `<li><strong>${esc(i.file)}</strong> <span class="muted">${i.organisme ? `${esc(i.organisme)} · ` : ''}${new Date(i.at).toLocaleDateString('fr-FR')}</span></li>`).join('');

  // Une catégorie : ses vignettes de totaux, puis ses cartes.
  const part = (title, figures, cards) => `<h2 class="section">${title}</h2>${figures}<div class="projects">${cards}</div>`;
  return `${greeting}
    ${results.length ? part('Mes placements', tiles(results), projects) : ''}
    ${loans ? part('Mes prêts', loans.tiles, loans.cards) : ''}
    <div class="columns">
      <section class="card"><h2>À faire</h2>${todo.length ? `<ul class="list">${todo.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="muted">Tout est à jour.</p>'}</section>
      <section class="card"><h2>Activité récente</h2>${activity ? `<ul class="list">${activity}</ul>` : '<p class="muted">Aucun fichier importé.</p>'}</section>
    </div>`;
}

/* ---------- Comparaison ---------- */

function settingsOf(key, known) {
  if (!views.has(key)) views.set(key, { slots: new Map(), touched: false });
  const view = views.get(key);
  const ids = new Set(known.map((r) => r.placement.id));
  for (const id of view.slots.keys()) if (!ids.has(id)) view.slots.delete(id);
  if (!view.touched) for (const r of known) if (r.index.length > 1) select(view.slots, r.placement.id);
  return view;
}

/** Chaque placement garde sa couleur tant que sa courbe reste affichée. */
function select(slots, id) {
  if (slots.size >= MAX_LINES || slots.has(id)) return;
  const used = new Set(slots.values());
  for (let s = 1; s <= MAX_LINES; s++) if (!used.has(s)) { slots.set(id, s); return; }
}

function comparison(results, view) {
  const known = results.filter((r) => r.value !== null).sort((a, b) => b.value - a.value);
  const ranked = known.filter((r) => r.rate !== null).sort((a, b) => b.rate - a.rate);
  const { slots } = view;
  return `
    <section class="card"><h2>Quels placements rapportent le plus ?</h2>
      <p class="muted">Rendement annualisé (TRI), tenant compte des dates de versement. Calculé à partir de 90 jours d’historique. Net : impôts et prélèvements déduits ; brut : avant.</p>
      ${ranked.length ? barChart(ranked.map((r) => ({
        label: label(r.placement), value: r.rate, text: `${pct(r.rate)} ${basisOf([r])}`, color: r.rate >= 0 ? 'var(--s1)' : 'var(--s8)',
        tip: `${label(r.placement)}\n${pct(r.rate)} par an (${basisOf([r])})\nDu ${day(r.start)} au ${day(r.date)}`,
      }))) : '<p class="muted">Pas encore assez d’historique.</p>'}
    </section>
    <section class="card"><h2>Évolution comparée (base 100)</h2>
      <p class="muted">Performance hors effet des versements et retraits. 100 = départ. Jusqu’à ${MAX_LINES} courbes.</p>
      <select id="period" aria-label="Période">${[[0, 'Tout l’historique'], [1, '1 an'], [3, '3 ans'], [5, '5 ans']]
        .map(([v, t]) => `<option value="${v}" ${v === period ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <div class="legend">${known.filter((r) => r.index.length > 1).map((r) => {
        const on = slots.has(r.placement.id);
        return `<label><input type="checkbox" data-id="${esc(r.placement.id)}" ${on ? 'checked' : ''} ${!on && slots.size >= MAX_LINES ? 'disabled' : ''}>
          <span class="swatch" ${on ? `style="background:var(--s${slots.get(r.placement.id)})"` : ''}></span>${esc(label(r.placement))}</label>`;
      }).join('')}</div>
      <div id="index-chart"></div>
    </section>`;
}

const history = () => `<section class="card"><h2>Valeur et capital investi</h2>
  <div class="legend">${legend(['Valeur', 'Capital investi'])}</div>
  <div id="total-chart"></div></section>`;

/** La comparaison porte sur un seul type à la fois : par défaut, celui qui pèse le plus. */
function typeChoice(results) {
  const types = CATEGORIES.map((c) => ({ c, v: sum(results.filter((r) => r.placement.category === c)) }))
    .filter((t) => results.some((r) => r.placement.category === t.c)).sort((a, b) => b.v - a.v).map((t) => t.c);
  const type = types.includes(comparedType) ? comparedType : types[0];
  const select = `<section class="card"><label>Type de placement comparé <select id="compared-type">
    ${types.map((t) => `<option ${t === type ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label></section>`;
  return { type, select };
}

function allocation(results) {
  const total = sum(results);
  const rows = results.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  return `<section class="card"><h2>Répartition entre ces placements</h2>${barChart(rows.map((r) => ({
    label: label(r.placement), value: r.value, color: 'var(--s1)', text: `${Math.round((r.value / total) * 100)} %`, tip: `${label(r.placement)}\n${eur(r.value)}`,
  })))}</section>`;
}

/* ---------- Un organisme, ou l'un de ses placements ---------- */

/** Comme pour une banque et ses prêts : avec plusieurs placements, l'organisme les résume et chacun a sa page. */
function establishment(state, { page, name }, own, view, readOnly) {
  const several = page === 'organisme' && own.length > 1;
  const dated = page === 'placement' ? `dernière donnée : ${own[0].date ? day(own[0].date) : '—'}` : lastData(state, name);
  const table = (title, note) => `<section class="card"><h2>${title}</h2>${placementTable(own, staleData(state), { short: true })}${note}</section>`;
  const curves = `${history()}${monthlySection(own)}${comparison(own, view)}`;
  const intro = `<p class="muted">${dated[0].toUpperCase()}${dated.slice(1)}</p>${tiles(own)}`;
  if (several) {
    return `${intro}${table('Mes placements dans cet établissement', '<p class="muted">Ouvrez un placement pour voir son détail, changer son type ou le supprimer.</p>')}${curves}`;
  }
  return `${intro}${own.map((r) => accountDetails(r.placement)).join('')}${curves}
    ${page === 'organisme' ? table('Placements', '') : ''}${readOnly ? '' : placementSettings(own)}`;
}

/* ---------- Rendu ---------- */

export function renderView(root, state, route, actions, readOnly = false, user = '') {
  const results = analyseAll(state);
  const compared = route.page === 'comparaison' ? typeChoice(results) : null;
  const own = compared ? results.filter((r) => r.placement.category === compared.type)
    : route.page === 'organisme' ? results.filter((r) => r.placement.organisme === route.name)
      : route.page === 'placement' ? results.filter((r) => r.placement.id === route.name) : results;
  const rerender = () => renderView(root, state, route, actions, readOnly, user);
  const view = settingsOf(compared ? `type:${compared.type}` : route.name ?? '', own.filter((r) => r.value !== null));
  const empty = '<div class="card empty"><p>Aucun placement ici pour le moment.</p></div>';

  // Synthèse et comparaison ont une partie « Placements » et une partie « Prêts ».
  const part = (key, title, content) => {
    const fold = `partie:${route.page}:${key}`;
    return `<details class="part" data-fold="${fold}" ${isOpen(fold, true) ? 'open' : ''}><summary><h2>${title}</h2></summary>${content}</details>`;
  };
  const parts = (placements, loans) => part('placements', 'Placements', placements) + part('prets', 'Prêts', loans);

  if (route.page === 'accueil') root.innerHTML = `<div class="home">${home(state, results, { readOnly, user })}</div>`;
  else if (route.page === 'synthese') root.innerHTML = parts(own.length ? synthesis(own) : empty, loanSynthesis(state));
  else if (route.page === 'comparaison') {
    root.innerHTML = parts(own.length ? compared.select + comparison(own, view) + history() + allocation(own) : empty, loanComparison(state));
  } else if (!own.length) root.innerHTML = empty;
  else if (route.page === 'placements') root.innerHTML = placementList(organismesOf(state), own, staleData(state));
  else root.innerHTML = establishment(state, route, own, view, readOnly);

  bindFolds(root);
  const typeSelect = root.querySelector('#compared-type');
  if (typeSelect) typeSelect.onchange = () => { comparedType = typeSelect.value; rerender(); };
  drawMonthly(root, own);
  loanCurveChart(root, state);

  const total = root.querySelector('#total-chart');
  if (total) {
    const points = totalSeries(state, own);
    lineChart(total, [
      { name: 'Valeur', color: 'var(--s1)', points: points.map((h) => ({ date: h.date, y: h.value })) },
      { name: 'Capital investi', color: 'var(--s2)', points: points.map((h) => ({ date: h.date, y: h.invested })) },
    ], eur);
  }

  const index = root.querySelector('#index-chart');
  if (index) {
    const latest = latestOf(own);
    const cutoff = period && latest ? `${+latest.slice(0, 4) - period}${latest.slice(4)}` : '';
    const series = own.filter((r) => view.slots.has(r.placement.id)).map((r) => {
      const points = r.index.filter((p) => p.date >= cutoff);
      const base = points[0]?.level;
      return { name: label(r.placement), color: `var(--s${view.slots.get(r.placement.id)})`, points: points.map((p) => ({ date: p.date, y: (p.level / base) * 100 })) };
    }).filter((s) => s.points.length > 1);
    lineChart(index, series, (v) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }));
    root.querySelector('#period').onchange = (e) => { period = +e.target.value; rerender(); };
  }
  for (const box of root.querySelectorAll('[data-id]')) {
    box.onchange = () => { view.touched = true; if (box.checked) select(view.slots, box.dataset.id); else view.slots.delete(box.dataset.id); rerender(); };
  }

  for (const el of root.querySelectorAll('[data-category]')) el.onchange = () => actions.update(el.dataset.category, { category: el.value });
  for (const el of root.querySelectorAll('[data-taxes]')) el.onchange = () => actions.update(el.dataset.taxes, { taxes: el.value });
  for (const el of root.querySelectorAll('[data-complete]')) el.onchange = () => actions.update(el.dataset.complete, { complete: el.checked });
  for (const el of root.querySelectorAll('[data-remove]')) el.onclick = () => actions.remove(el.dataset.remove);
  bindPlacementFilters(root, results, staleData(state));
  for (const g of root.querySelectorAll('[data-tip]')) {
    g.addEventListener('pointermove', (e) => showTip(e, g.dataset.tip));
    g.addEventListener('pointerleave', hideTip);
  }
}
