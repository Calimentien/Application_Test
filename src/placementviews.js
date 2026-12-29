// Placements : la liste (« Liste placements » et page d'un organisme) et leurs réglages.
import { bulb, isStale } from './alerts.js';
import { bankable, byOrganisme, holderOf, nameOf, titleOf } from './banks.js';
import { bindFilters, isOpen } from './fold.js';
import { day, esc, eur, pct, sign } from './format.js';
import { CATEGORIES, normalize } from './import.js';
import { withSite } from './links.js';
import { totals } from './perf.js';
import { placementPath } from './router.js';
import { basisOf, knownTaxes, rateHtml, taxesOf } from './taxes.js';
import { block, cardTable, tileRow } from './ui.js';

const filters = { text: '', category: '', organisme: '' };
export const setSearch = (text) => { Object.assign(filters, { text, category: '', organisme: '' }); };
export const label = (p) => (p.name === holderOf(p) ? nameOf(p) : `${holderOf(p)} · ${nameOf(p)}`);
export const latestOf = (results) => results.reduce((m, r) => (r.date > m ? r.date : m), '');

const RATE_NOTE = {
  net: 'Net : impôts et prélèvements déduits',
  brut: 'Brut : avant impôts et prélèvements',
  'brut + net': 'Mélange de placements bruts et nets d’impôts',
  'brut/net ?': 'Brut ou net d’impôts : non précisé pour tous',
};

/** Les quatre vignettes de totaux d'un ensemble de placements. */
export function placementTiles(results) {
  const total = totals(results);
  return `${tileRow([
    ['Valeur totale', eur(total.value)],
    ['Capital investi net', eur(total.gain === null ? null : total.invested)],
    ['Gain (revenus compris)', eur(total.gain), sign(total.gain)],
    ['Rendement annualisé', pct(total.rate), sign(total.rate), total.rate === null ? '' : RATE_NOTE[basisOf(results)]],
  ])}${total.unmeasured ? `<p class="muted">${total.unmeasured} placement(s) sans historique suffisant : compté(s) dans la valeur totale, pas dans le gain.</p>` : ''}`;
}

const COLUMNS = ['Type', 'Valeur', 'Gain', 'Rendement / an', 'Investi net', 'Dernière donnée'];

/**
 * Une ligne par placement, puis leur total. Avec les notifications, une ampoule dit si chacun est à jour.
 * « grouped » : une ligne par organisme avec ses totaux, ses placements repliables en dessous ;
 * « short » : la page d'un organisme, où son nom est inutile devant chaque placement.
 */
export function placementTable(results, alerts, { grouped = false, short = false, links } = {}) {
  const row = (name, r, type, basis) => ({
    name,
    cells: [[esc(type)], [eur(r.value)], [eur(r.gain), sign(r.gain)], [rateHtml(r.rate, basis), sign(r.rate)],
      [eur(r.gain == null ? null : r.invested)], [r.date ? day(r.date) : '—']],
  });
  const sumRow = (name, list) => {
    const types = new Set(list.map((r) => r.placement.category));
    return row(name, { ...totals(list), date: latestOf(list.filter((r) => r.date)) },
      types.size === 1 ? [...types][0] : '—', basisOf(list.filter((r) => r.rate != null)));
  };
  const one = (r, extra = {}) => ({
    ...(alerts && { lead: bulb(isStale(alerts, r.placement)) }),
    ...row(`<a href="${placementPath(r.placement.id)}">${esc(grouped || short ? nameOf(r.placement) : label(r.placement))}</a>${
      r.pending ? ' <span class="badge" title="Opérations postérieures à la dernière valeur">à actualiser</span>' : ''}`, r, r.placement.category, basisOf([r])),
    ...extra,
  });
  const rows = grouped ? byOrganisme(results, (r) => r.placement).flatMap(([organisme, own]) => {
    const key = `etab:${organisme}`;
    const open = isOpen(key, true) || filters.text !== ''; // une recherche montre ce qu'elle trouve
    // Repliée ou non, la ligne de l'organisme signale un retard parmi ses placements.
    const late = alerts && own.some((r) => isStale(alerts, r.placement));
    const title = titleOf(organisme, own.map((r) => r.placement));
    return [{ attrs: 'class="type"', ...(late && { lead: bulb(true) }),
      ...sumRow(withSite(`<button class="toggle" data-fold="${esc(key)}" aria-expanded="${open}">${esc(title)} (${own.length})</button>`, links, organisme, title), own) },
    ...own.map((r) => one(r, { attrs: `class="in-group" data-group="${esc(key)}" ${open ? '' : 'hidden'}` }))];
  }) : results.map((r) => one(r));
  if (results.length > 1) rows.push({ attrs: 'class="total"', ...sumRow('Total', results) });
  return cardTable(['Placement', ...COLUMNS], rows, { empty: 'Aucun placement ne correspond.', lead: alerts && 'État' });
}

const SETTINGS = {
  category: (el) => ({ category: el.value }), taxes: (el) => ({ taxes: el.value }), complete: (el) => ({ complete: el.checked }),
};
function bindSettings(root, actions) {
  for (const [key, patch] of Object.entries(SETTINGS)) {
    for (const el of root.querySelectorAll(`[data-${key}]`)) el.onchange = () => actions.update(el.dataset[key], patch(el));
  }
  for (const el of root.querySelectorAll('[data-bank]')) el.onchange = () => actions.bank(el.dataset.bank, el.value.trim());
  for (const el of root.querySelectorAll('[data-remove]')) el.onclick = () => actions.remove(el.dataset.remove);
}

/** La banque qui détient le placement ; vide, on revient à l'organisme des fichiers. */
const bankField = (p) => (bankable(p)
  ? `<label>Organisme bancaire <input type="text" data-bank="${esc(p.id)}" list="banks" maxlength="60" value="${esc(holderOf(p))}"></label>` : '');

export const placementSettings = (results, actions, banks) => block(`<section class="card"><h2>Réglages des placements</h2>
  <datalist id="banks">${banks.map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>
  ${results.map((r) => {
    const id = esc(r.placement.id);
    return `<fieldset class="setting"><legend>${esc(label(r.placement))}</legend>
      <label>Type <select data-category="${id}">${CATEGORIES.map((c) => `<option ${c === r.placement.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      ${bankField(r.placement)}
      <label title="Les versements importés remontent à l’ouverture"><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null ? 'disabled' : ''}> Historique complet</label>
      ${knownTaxes(r.placement) ? '' : `<label>Montants <select data-taxes="${id}">${[['', 'non précisé'], ['brut', 'bruts (avant impôts)'], ['net', 'nets (après impôts)']]
        .map(([v, t]) => `<option value="${v}" ${v === taxesOf(r.placement) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`}
      <button class="danger" data-remove="${id}">Supprimer</button></fieldset>`;
  }).join('')}</section>`, (root) => bindSettings(root, actions));

const matching = (results) => results.filter((r) => (!filters.category || r.placement.category === filters.category)
  && (!filters.organisme || holderOf(r.placement) === filters.organisme)
  && normalize(label(r.placement)).includes(normalize(filters.text)));

/** « Liste placements » : seul le tableau est redessiné pendant la saisie. */
export function placementList(results, alerts, links) {
  const table = () => placementTable(matching(results), alerts, { grouped: true, links });
  const organismes = byOrganisme(results, (r) => r.placement).map(([name, own]) => [name, titleOf(name, own.map((r) => r.placement))]);
  const choice = (name, all, values) => `<select id="f-${name}" aria-label="${all}"><option value="">${all}</option>
    ${values.map(([v, text]) => `<option value="${esc(v)}" ${v === filters[name] ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>`;
  return block(`<section class="card">
    <div class="filters"><input type="text" id="f-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      ${choice('category', 'Tous les types', CATEGORIES.map((c) => [c, c]))}${choice('organisme', 'Tous les placements', organismes)}</div>
    <div id="rows">${table()}</div>
    <p class="muted">${bulb(false)} à jour · ${bulb(true)} à mettre à jour (voir la cloche).</p>
    <p class="muted">Cliquez sur un organisme pour replier ses placements. Pour changer le type d’un placement ou le supprimer, ouvrez-le.</p></section>`, (root) => bindFilters(root, 'f', filters, '#rows', table));
}
