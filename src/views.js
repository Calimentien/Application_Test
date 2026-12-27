// Les pages de l'application : accueil, comparaison, placements, organismes.
import { CATEGORIES, normalize } from './import.js';
import { analyseAll, days, totalSeries, totals } from './perf.js';
import { barChart, hideTip, lineChart, showTip } from './charts.js';
import { day, esc, eur, pct } from './format.js';

const MAX_LINES = 6;
const STALE_DAYS = 45;
const views = new Map(); // réglages des courbes, propres à chaque page
let period = 0;
const filters = { text: '', category: '', organisme: '' };

export const setSearch = (text) => { Object.assign(filters, { text, category: '', organisme: '' }); };
export const organismesOf = (state) => [...new Set(Object.values(state.placements).map((p) => p.organisme))].sort((a, b) => a.localeCompare(b, 'fr'));
export const orgLink = (organisme) => `#/organisme/${encodeURIComponent(organisme)}`;

const label = (p) => (p.name === p.organisme ? p.name : `${p.organisme} · ${p.name}`);
const sign = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
const sum = (list) => list.reduce((s, r) => s + (r.value ?? 0), 0);
const latestOf = (results) => results.reduce((m, r) => (r.date > m ? r.date : m), '');

const tiles = (total) => `<div class="tiles">
    <div class="card"><div class="muted">Valeur totale</div><div class="tile-value">${eur(total.value)}</div></div>
    <div class="card"><div class="muted">Capital investi net</div><div class="tile-value">${eur(total.gain === null ? null : total.invested)}</div></div>
    <div class="card"><div class="muted">Gain (revenus compris)</div><div class="tile-value ${sign(total.gain)}">${eur(total.gain)}</div></div>
    <div class="card"><div class="muted">Rendement annualisé</div><div class="tile-value ${sign(total.rate)}">${pct(total.rate)}</div></div>
  </div>
  ${total.unmeasured ? `<p class="muted">${total.unmeasured} placement(s) sans historique suffisant : compté(s) dans la valeur totale, pas dans le gain.</p>` : ''}`;

/* ---------- Détail d'un compte de prêts ---------- */

const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const fact = (text, value, note = '') => `<div class="card"><div class="muted">${text}</div><div class="tile-value">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;

function loanDetails({ details: d }) {
  if (!d) return '';
  const rows = [...d.months].reverse().map((m) => `<tr><td>${m.month.split('-').reverse().join('/')}</td>
    <td>${euros(m.capital)}</td><td>${euros(m.interest)}</td><td>${euros(m.tax)}</td><td>${euros(m.interest - m.tax)}</td></tr>`).join('');
  return `<h2 class="section">Détail des prêts au ${day(d.date)}</h2>
    <div class="tiles">
      ${fact('Capital en cours de prêt', euros(d.lent), `${d.openLoans} prêt(s) en cours, ${d.closedLoans} remboursé(s)`)}
      ${fact('Liquidités sur le compte', euros(d.cash))}
      ${fact('Intérêts bruts reçus', euros(d.interest))}
      ${fact('Prélèvements fiscaux et sociaux', euros(d.tax))}
      ${fact('Intérêts nets', euros(d.interest - d.tax), d.bonus ? `+ ${euros(d.bonus)} de bonus` : '')}
      ${fact('Capital remboursé', euros(d.capital))}
    </div>
    <section class="card"><h2>Remboursements par mois</h2><div class="table-wrap"><table>
      <thead><tr><th>Mois</th><th>Capital</th><th>Intérêts bruts</th><th>Prélèvements</th><th>Intérêts nets</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
      <p class="muted">La valeur compte le capital en cours à son montant prêté : les retards ou pertes possibles ne sont pas déduits.</p></section>`;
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
    const latest = latestOf(own);
    return `<a class="card project" href="${orgLink(name)}">
      <span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span>
      <strong>${esc(name)}</strong>
      <span class="muted">${own.length} placement(s) · ${latest ? `au ${day(latest)}` : 'sans valeur'}</span>
      <span class="tile-value">${eur(total.value)}</span>
      <span class="${sign(total.rate)}">${pct(total.rate)} par an</span></a>`;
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

  return `${tiles(totals(results))}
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
          <span class="swatch" ${on ? `style="background:var(--s${slots.get(r.placement.id)})"` : ''}></span>${esc(label(r.placement))}</label>`;
      }).join('')}</div>
      <div id="index-chart"></div>
    </section>`;
}

const history = () => `<section class="card"><h2>Valeur et capital investi</h2>
  <div class="legend"><label><span class="swatch" style="background:var(--s1)"></span>Valeur</label><label><span class="swatch" style="background:var(--s2)"></span>Capital investi</label></div>
  <div id="total-chart"></div></section>`;

function allocation(results) {
  const total = sum(results);
  const rows = CATEGORIES.map((c) => ({ c, v: sum(results.filter((r) => r.placement.category === c)) }))
    .filter((e) => e.v > 0).sort((a, b) => b.v - a.v);
  return `<section class="card"><h2>Répartition par type</h2>${barChart(rows.map((e) => ({
    label: e.c, value: e.v, color: 'var(--s1)', text: `${Math.round((e.v / total) * 100)} %`, tip: `${e.c}\n${eur(e.v)}`,
  })))}</section>`;
}

/* ---------- Tableau des placements ---------- */

const table = (results, readOnly) => `<div class="table-wrap"><table>
  <thead><tr><th>Placement</th><th>Valeur</th><th>Gain</th><th>Rendement / an</th><th>Investi net</th><th>Revenus</th><th>Au</th><th>Type</th><th title="Les versements importés remontent à l’ouverture">Historique complet</th><th></th></tr></thead>
  <tbody>${results.map((r) => {
    const id = esc(r.placement.id);
    return `<tr><td><a href="${orgLink(r.placement.organisme)}">${esc(label(r.placement))}</a>${r.pending ? ' <span class="badge" title="Opérations postérieures à la dernière valeur">à actualiser</span>' : ''}</td>
      <td>${eur(r.value)}</td><td class="${sign(r.gain)}">${eur(r.gain)}</td><td class="${sign(r.rate)}">${pct(r.rate)}</td>
      <td>${eur(r.gain == null ? null : r.invested)}</td><td>${eur(r.revenue)}</td><td>${day(r.date)}</td>
      <td><select data-category="${id}" ${readOnly ? 'disabled' : ''}>${CATEGORIES.map((c) => `<option ${c === r.placement.category ? 'selected' : ''}>${c}</option>`).join('')}</select></td>
      <td><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null || readOnly ? 'disabled' : ''} aria-label="Historique complet"></td>
      <td>${readOnly ? '' : `<button class="danger" data-remove="${id}">Supprimer</button>`}</td></tr>`;
  }).join('') || '<tr><td colspan="10">Aucun placement ne correspond.</td></tr>'}</tbody></table></div>`;

const matching = (results) => results.filter((r) => (!filters.category || r.placement.category === filters.category)
  && (!filters.organisme || r.placement.organisme === filters.organisme)
  && normalize(label(r.placement)).includes(normalize(filters.text)));

function list(state, results, readOnly) {
  const choice = (name, all, values) => `<select id="f-${name}" aria-label="${all}"><option value="">${all}</option>
    ${values.map((v) => `<option ${v === filters[name] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  return `<section class="card">
    <div class="filters"><input type="text" id="f-text" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      ${choice('organisme', 'Tous les organismes', organismesOf(state))}${choice('category', 'Tous les types', CATEGORIES)}</div>
    <div id="rows">${table(matching(results), readOnly)}</div></section>`;
}

/* ---------- Rendu ---------- */

export function renderView(root, state, route, actions, readOnly = false) {
  const results = analyseAll(state);
  const own = route.page === 'organisme' ? results.filter((r) => r.placement.organisme === route.name) : results;
  const rerender = () => renderView(root, state, route, actions, readOnly);
  const view = settingsOf(route.name ?? '', own.filter((r) => r.value !== null));
  const empty = '<div class="card empty"><p>Aucun placement ici pour le moment.</p></div>';

  if (route.page === 'accueil') root.innerHTML = home(state, results, { readOnly });
  else if (!own.length) root.innerHTML = empty;
  else if (route.page === 'comparaison') root.innerHTML = comparison(own, view) + history() + allocation(own);
  else if (route.page === 'placements') root.innerHTML = list(state, own, readOnly);
  else {
    root.innerHTML = `${tiles(totals(own))}${own.map((r) => loanDetails(r.placement)).join('')}${history()}${comparison(own, view)}
      <section class="card"><h2>Placements</h2>${table(own, readOnly)}</section>`;
  }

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

  const bindRows = () => {
    for (const el of root.querySelectorAll('[data-category]')) el.onchange = () => actions.update(el.dataset.category, { category: el.value });
    for (const el of root.querySelectorAll('[data-complete]')) el.onchange = () => actions.update(el.dataset.complete, { complete: el.checked });
    for (const el of root.querySelectorAll('[data-remove]')) el.onclick = () => actions.remove(el.dataset.remove);
  };
  bindRows();
  for (const name of ['text', 'organisme', 'category']) {
    const control = root.querySelector(`#f-${name}`);
    if (!control) continue;
    // Seul le tableau est redessiné, pour ne pas perdre la saisie en cours.
    control.oninput = () => { filters[name] = control.value; root.querySelector('#rows').innerHTML = table(matching(results), readOnly); bindRows(); };
  }
  for (const g of root.querySelectorAll('[data-tip]')) {
    g.addEventListener('pointermove', (e) => showTip(e, g.dataset.tip));
    g.addEventListener('pointerleave', hideTip);
  }
}
