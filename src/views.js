// Les pages de l'application : accueil, comparaison, placements, organismes.
import { CATEGORIES, normalize } from './import.js';
import { analyseAll, days, totalSeries, totals } from './perf.js';
import { barChart, hideTip, lineChart, showTip } from './charts.js';
import { day, esc, eur, pct } from './format.js';
import { bindFolds, isOpen } from './fold.js';
import { loanComparison, loanCurveChart, loanSynthesis } from './loanviews.js';
import { basisOf, isKnownOrganisme, rateHtml, taxesOf } from './taxes.js';
import { drawMonthly, monthlySection, synthesis } from './synthese.js';

const MAX_LINES = 6;
const STALE_DAYS = 45;
const views = new Map(); // réglages des courbes, propres à chaque page
let period = 0;
let comparedType = '';
const filters = { text: '', category: '', organisme: '' };

export const setSearch = (text) => { Object.assign(filters, { text, category: '', organisme: '' }); };
export const organismesOf = (state) => [...new Set(Object.values(state.placements).map((p) => p.organisme))].sort((a, b) => a.localeCompare(b, 'fr'));
export const orgLink = (organisme) => `#/organisme/${encodeURIComponent(organisme)}`;

const label = (p) => (p.name === p.organisme ? p.name : `${p.organisme} · ${p.name}`);
const sign = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
const sum = (list) => list.reduce((s, r) => s + (r.value ?? 0), 0);
const latestOf = (results) => results.reduce((m, r) => (r.date > m ? r.date : m), '');

/** Date de la dernière valeur ou opération connue d'un organisme, ou '' s'il n'y en a pas. */
export const lastDataOf = (state, organisme) => [...state.values, ...state.flows]
  .reduce((m, r) => (r.date > m && state.placements[r.id]?.organisme === organisme ? r.date : m), '');
const lastData = (state, name) => { const date = lastDataOf(state, name); return date ? `dernière donnée : ${day(date)}` : 'aucune donnée'; };

/** Pour la page d'import : jusqu'où va chaque organisme. */
export const lastDataList = (state) => organismesOf(state)
  .map((name) => `<li><a href="${orgLink(name)}">${esc(name)}</a> — ${lastData(state, name)}</li>`).join('');

const tile = ([text, value, tone = '', note = '']) => `<div class="card"><div class="muted">${text}</div><div class="tile-value ${tone}">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;
const tileRow = (list) => `<div class="tiles">${list.map(tile).join('')}</div>`;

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

/* ---------- Détail d'un compte de prêts ---------- */

const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function loanDetails({ id, details: d }) {
  if (!d) return '';
  // Certains relevés ne contiennent aucun prélèvement : ni tuile ni colonnes dans ce cas.
  const taxed = d.tax !== undefined;
  const cells = (m) => [m.capital, m.interest, ...(taxed ? [m.tax, m.interest - m.tax] : [])].map((v) => `<td>${euros(v)}</td>`).join('');
  const rows = [...d.months].reverse().map((m) => `<tr><td>${m.month.split('-').reverse().join('/')}</td>${cells(m)}</tr>`).join('');
  return `<h2 class="section">Détail des prêts au ${day(d.date)}</h2>
    ${tileRow([
      ['Capital en cours de prêt', euros(d.lent), '', `${d.openLoans} prêt(s) en cours, ${d.closedLoans} remboursé(s)`],
      ...(d.cash === undefined ? [] : [['Liquidités sur le compte', euros(d.cash)]]),
      ['Intérêts bruts reçus', euros(d.interest)],
      ...(taxed ? [
        ['Prélèvements fiscaux et sociaux', euros(d.tax)],
        ['Intérêts nets', euros(d.interest - d.tax), '', d.bonus ? `+ ${euros(d.bonus)} de bonus` : ''],
      ] : []),
      ['Capital remboursé', euros(d.capital)],
    ])}
    <details class="card fold" data-fold="mois:${esc(id)}" ${isOpen(`mois:${id}`, false) ? 'open' : ''}><summary><h2>Remboursements par mois</h2></summary><div class="table-wrap"><table>
      <thead><tr><th>Mois</th><th>Capital</th><th>Intérêts bruts</th>${taxed ? '<th>Prélèvements</th><th>Intérêts nets</th>' : ''}</tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">La valeur compte le capital en cours à son montant prêté : les retards ou pertes possibles ne sont pas déduits.</p></details>`;
}

/* ---------- Accueil ---------- */

function home(state, results, { readOnly }) {
  if (!results.length) {
    return `<div class="card empty"><h2>Bienvenue</h2><p>Aucun placement pour le moment.</p>
      ${readOnly ? '' : '<p><a class="button primary" href="#/import">Importer un premier fichier</a> <a class="button" href="#/donnees">Voir des données d’exemple</a></p>'}</div>`;
  }
  const projects = organismesOf(state).map((name) => {
    const own = results.filter((r) => r.placement.organisme === name);
    const total = totals(own.filter((r) => r.value !== null));
    return `<a class="card project" href="${orgLink(name)}">
      <span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span>
      <strong>${esc(name)}</strong>
      <span class="muted">${own.length} placement(s) · ${lastData(state, name)}</span>
      <span class="tile-value">${eur(total.value)}</span>
      <span class="${sign(total.rate)}">${pct(total.rate)} par an${total.rate === null ? '' : ` (${basisOf(own)})`}</span></a>`;
  }).join('');

  const today = new Date().toLocaleDateString('sv-SE');
  const todo = results.flatMap((r) => {
    const link = `<a href="${orgLink(r.placement.organisme)}">${esc(label(r.placement))}</a>`;
    if (r.value === null) return [`${link} : aucune valeur connue.`];
    if (r.pending) return [`${link} : des opérations sont postérieures à la dernière valeur.`];
    const age = days(r.date, today);
    return age > STALE_DAYS ? [`${link} : dernière valeur il y a ${age} jours.`] : [];
  });
  const activity = [...(state.imports ?? [])].reverse().slice(0, 6)
    .map((i) => `<li><strong>${esc(i.file)}</strong> <span class="muted">${i.organisme ? `${esc(i.organisme)} · ` : ''}${new Date(i.at).toLocaleDateString('fr-FR')}</span></li>`).join('');

  return `${tiles(results)}
    <h2 class="section">Mes organismes</h2><div class="projects">${projects}</div>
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
  <div class="legend"><label><span class="swatch" style="background:var(--s1)"></span>Valeur</label><label><span class="swatch" style="background:var(--s2)"></span>Capital investi</label></div>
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

/* ---------- Tableau des placements ---------- */

// Sur écran étroit, chaque ligne devient une carte : « data-label » sert alors d'en-tête.
const COLUMNS = ['Type', 'Valeur', 'Gain', 'Rendement / an', 'Investi net', 'Dernière donnée'];

/** Une ligne par placement, sur une seule hauteur comme la liste des prêts, puis leur total. */
function table(results) {
  const row = (name, r, type, basis) => {
    const cells = [[esc(type)], [eur(r.value)], [eur(r.gain), sign(r.gain)], [rateHtml(r.rate, basis), sign(r.rate)],
      [eur(r.gain == null ? null : r.invested)], [r.date ? day(r.date) : '—']];
    return `<tr><td>${name}</td>${cells.map(([text, tone = ''], i) => `<td data-label="${COLUMNS[i]}" class="${tone}">${text}</td>`).join('')}</tr>`;
  };
  const rows = results.map((r) => row(`<a href="${orgLink(r.placement.organisme)}">${esc(label(r.placement))}</a>${
    r.pending ? ' <span class="badge" title="Opérations postérieures à la dernière valeur">à actualiser</span>' : ''}`, r, r.placement.category, basisOf([r])));
  if (results.length > 1) {
    const types = new Set(results.map((r) => r.placement.category));
    rows.push(row('<strong>Total</strong>', { ...totals(results), date: latestOf(results.filter((r) => r.date)) },
      types.size === 1 ? [...types][0] : '—', basisOf(results.filter((r) => r.rate != null))));
  }
  return `<div class="table-wrap"><table class="cards"><thead><tr>${['Placement', ...COLUMNS].map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.join('') || `<tr><td colspan="${COLUMNS.length + 1}">Aucun placement ne correspond.</td></tr>`}</tbody></table></div>`;
}

const settings = (results) => `<section class="card"><h2>Réglages des placements</h2>
  ${results.map((r) => {
    const id = esc(r.placement.id);
    return `<fieldset class="setting"><legend>${esc(label(r.placement))}</legend>
      <label>Type <select data-category="${id}">${CATEGORIES.map((c) => `<option ${c === r.placement.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label title="Les versements importés remontent à l’ouverture"><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null ? 'disabled' : ''}> Historique complet</label>
      ${isKnownOrganisme(r.placement.organisme) ? '' : `<label>Montants <select data-taxes="${id}">${[['', 'non précisé'], ['brut', 'bruts (avant impôts)'], ['net', 'nets (après impôts)']]
        .map(([v, t]) => `<option value="${v}" ${v === taxesOf(r.placement) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}
      <button class="danger" data-remove="${id}">Supprimer</button></fieldset>`;
  }).join('')}</section>`;

const matching = (results) => results.filter((r) => (!filters.category || r.placement.category === filters.category)
  && (!filters.organisme || r.placement.organisme === filters.organisme)
  && normalize(label(r.placement)).includes(normalize(filters.text)));

function list(state, results) {
  const choice = (name, all, values) => `<select id="f-${name}" aria-label="${all}"><option value="">${all}</option>
    ${values.map((v) => `<option ${v === filters[name] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  return `<section class="card">
    <div class="filters"><input type="text" id="f-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      ${choice('organisme', 'Tous les organismes', organismesOf(state))}${choice('category', 'Tous les types', CATEGORIES)}</div>
    <div id="rows">${table(matching(results))}</div>
    <p class="muted">Pour changer le type d’un placement ou le supprimer, ouvrez-le.</p></section>`;
}

/* ---------- Rendu ---------- */

export function renderView(root, state, route, actions, readOnly = false) {
  const results = analyseAll(state);
  const compared = route.page === 'comparaison' ? typeChoice(results) : null;
  const own = compared ? results.filter((r) => r.placement.category === compared.type)
    : route.page === 'organisme' ? results.filter((r) => r.placement.organisme === route.name) : results;
  const rerender = () => renderView(root, state, route, actions, readOnly);
  const view = settingsOf(compared ? `type:${compared.type}` : route.name ?? '', own.filter((r) => r.value !== null));
  const empty = '<div class="card empty"><p>Aucun placement ici pour le moment.</p></div>';

  // Synthèse et comparaison ont une partie « Placements » et une partie « Prêts ».
  const part = (key, title, content) => {
    const fold = `partie:${route.page}:${key}`;
    return `<details class="part" data-fold="${fold}" ${isOpen(fold, true) ? 'open' : ''}><summary><h2>${title}</h2></summary>${content}</details>`;
  };
  const parts = (placements, loans) => part('placements', 'Placements', placements) + part('prets', 'Prêts', loans);

  if (route.page === 'accueil') root.innerHTML = home(state, results, { readOnly });
  else if (route.page === 'synthese') root.innerHTML = parts(own.length ? synthesis(own) : empty, loanSynthesis(state));
  else if (route.page === 'comparaison') {
    root.innerHTML = parts(own.length ? compared.select + comparison(own, view) + history() + allocation(own) : empty, loanComparison(state));
  } else if (!own.length) root.innerHTML = empty;
  else if (route.page === 'placements') root.innerHTML = list(state, own);
  else {
    const dated = lastData(state, route.name);
    root.innerHTML = `<p class="muted">${dated[0].toUpperCase()}${dated.slice(1)}</p>${tiles(own)}${own.map((r) => loanDetails(r.placement)).join('')}${history()}${monthlySection(own)}${comparison(own, view)}
      <section class="card"><h2>Placements</h2>${table(own)}</section>${readOnly ? '' : settings(own)}`;
  }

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
  for (const name of ['text', 'organisme', 'category']) {
    const control = root.querySelector(`#f-${name}`);
    if (!control) continue;
    // Seul le tableau est redessiné, pour ne pas perdre la saisie en cours.
    control.oninput = () => { filters[name] = control.value; root.querySelector('#rows').innerHTML = table(matching(results)); };
  }
  for (const g of root.querySelectorAll('[data-tip]')) {
    g.addEventListener('pointermove', (e) => showTip(e, g.dataset.tip));
    g.addEventListener('pointerleave', hideTip);
  }
}
