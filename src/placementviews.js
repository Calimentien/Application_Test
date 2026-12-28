// Placements : la liste (« Liste placements » et page d'un organisme) et leurs réglages.
import { bulb, isStale } from './alerts.js';
import { day, esc, eur, sign } from './format.js';
import { CATEGORIES, normalize } from './import.js';
import { totals } from './perf.js';
import { orgPath } from './router.js';
import { basisOf, knownTaxes, rateHtml, taxesOf } from './taxes.js';
import { cardTable } from './ui.js';

const filters = { text: '', category: '', organisme: '' };
export const setSearch = (text) => { Object.assign(filters, { text, category: '', organisme: '' }); };
export const label = (p) => (p.name === p.organisme ? p.name : `${p.organisme} · ${p.name}`);
export const latestOf = (results) => results.reduce((m, r) => (r.date > m ? r.date : m), '');

const COLUMNS = ['Type', 'Valeur', 'Gain', 'Rendement / an', 'Investi net', 'Dernière donnée'];

/** Une ligne par placement, puis leur total. Avec les notifications, une ampoule dit si chacun est à jour. */
export function placementTable(results, alerts) {
  const row = (name, r, type, basis) => ({
    name,
    cells: [[esc(type)], [eur(r.value)], [eur(r.gain), sign(r.gain)], [rateHtml(r.rate, basis), sign(r.rate)],
      [eur(r.gain == null ? null : r.invested)], [r.date ? day(r.date) : '—']],
  });
  const rows = results.map((r) => row(`<a href="${orgPath(r.placement.organisme)}">${esc(label(r.placement))}</a>${
    r.pending ? ' <span class="badge" title="Opérations postérieures à la dernière valeur">à actualiser</span>' : ''}`, r, r.placement.category, basisOf([r])));
  if (alerts) results.forEach((r, i) => { rows[i].lead = bulb(isStale(alerts, r.placement)); });
  if (results.length > 1) {
    const types = new Set(results.map((r) => r.placement.category));
    rows.push({ attrs: 'class="total"', ...row('Total', { ...totals(results), date: latestOf(results.filter((r) => r.date)) },
      types.size === 1 ? [...types][0] : '—', basisOf(results.filter((r) => r.rate != null))) });
  }
  return cardTable(['Placement', ...COLUMNS], rows, { empty: 'Aucun placement ne correspond.', lead: alerts && 'État' });
}

export const placementSettings = (results) => `<section class="card"><h2>Réglages des placements</h2>
  ${results.map((r) => {
    const id = esc(r.placement.id);
    return `<fieldset class="setting"><legend>${esc(label(r.placement))}</legend>
      <label>Type <select data-category="${id}">${CATEGORIES.map((c) => `<option ${c === r.placement.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label title="Les versements importés remontent à l’ouverture"><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null ? 'disabled' : ''}> Historique complet</label>
      ${knownTaxes(r.placement) ? '' : `<label>Montants <select data-taxes="${id}">${[['', 'non précisé'], ['brut', 'bruts (avant impôts)'], ['net', 'nets (après impôts)']]
        .map(([v, t]) => `<option value="${v}" ${v === taxesOf(r.placement) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}
      <button class="danger" data-remove="${id}">Supprimer</button></fieldset>`;
  }).join('')}</section>`;

const matching = (results) => results.filter((r) => (!filters.category || r.placement.category === filters.category)
  && (!filters.organisme || r.placement.organisme === filters.organisme)
  && normalize(label(r.placement)).includes(normalize(filters.text)));

export function placementList(organismes, results, alerts) {
  const choice = (name, all, values) => `<select id="f-${name}" aria-label="${all}"><option value="">${all}</option>
    ${values.map((v) => `<option ${v === filters[name] ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
  return `<section class="card">
    <div class="filters"><input type="text" id="f-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      ${choice('category', 'Tous les types', CATEGORIES)}${choice('organisme', 'Tous les placements', organismes)}</div>
    <div id="rows">${placementTable(matching(results), alerts)}</div>
    <p class="muted">${bulb(false)} à jour · ${bulb(true)} à mettre à jour (voir la cloche).</p>
    <p class="muted">Pour changer le type d’un placement ou le supprimer, ouvrez-le.</p></section>`;
}

/** Seul le tableau est redessiné pendant la saisie. */
export function bindPlacementFilters(root, results, alerts) {
  for (const name of ['text', 'organisme', 'category']) {
    const control = root.querySelector(`#f-${name}`);
    if (control) control.oninput = () => { filters[name] = control.value; root.querySelector('#rows').innerHTML = placementTable(matching(results), alerts); };
  }
}
