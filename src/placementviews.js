// Placements : la liste (« Liste placements » et page d'un organisme) et leurs réglages.
import { bulb, isStale } from './alerts.js';
import { bankable, byOrganisme, holderOf, nameOf } from './banks.js';
import { filteredCard, foldGroup } from './fold.js';
import { day, esc, eur, pct, sign } from './format.js';
import { CATEGORIES, normalize } from './import.js';
import { withSite } from './links.js';
import { totals } from './perf.js';
import { placementPath } from './router.js';
import { sortableCards } from './sorttable.js';
import { basisOf, knownTaxes, rateHtml, taxesOf } from './taxes.js';
import { bankList, block, cardTable, options, sameText, tileRow } from './ui.js';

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

const COLUMNS = ['Placement', 'Type', 'Valeur', 'Gain', 'Rendement / an', 'Investi net', 'Dernière donnée'];

const line = (name, r, type, basis) => ({
  name,
  cells: [[esc(type)], [eur(r.value)], [eur(r.gain), sign(r.gain)], [rateHtml(r.rate, basis), sign(r.rate)],
    [eur(r.gain == null ? null : r.invested)], [r.date ? day(r.date) : '—']],
});

/** Les totaux d'un groupe de placements. */
function sumLine(name, list) {
  const types = new Set(list.map((r) => r.placement.category));
  return line(name, { ...totals(list), date: latestOf(list.filter((r) => r.date)) },
    types.size === 1 ? [...types][0] : '—', basisOf(list.filter((r) => r.rate != null)));
}
const totalLine = (results) => ({ attrs: 'class="total"', ...sumLine('Total', results) });

/** Un placement, avec l'ampoule qui dit s'il est à jour et ses valeurs de tri. */
const placementLine = (alerts) => (r) => ({
  lead: bulb(isStale(alerts, r.placement)),
  keys: [nameOf(r.placement), r.placement.category, r.value ?? null, r.gain ?? null, r.rate ?? null,
    r.gain == null ? null : r.invested, r.date ? Date.parse(r.date) : null],
  ...line(`<a href="${placementPath(r.placement.id)}">${esc(nameOf(r.placement))}</a>${
    r.pending ? ' <span class="badge" title="Opérations postérieures à la dernière valeur">à actualiser</span>' : ''}`, r, r.placement.category, basisOf([r])),
});

const sort = { column: 0, direction: 1 }; // gardé d'un établissement à l'autre

/** Page d'un établissement : un placement par ligne ; à partir de deux, un total et le tri par colonne. */
export function placementTable(results, alerts) {
  const rows = results.map(placementLine(alerts));
  return results.length > 1 ? sortableCards(COLUMNS, rows, sort, { total: totalLine(results), lead: 'État' })
    : cardTable(COLUMNS, rows, { lead: 'État' });
}

/** « Liste placements » : une ligne par organisme avec ses totaux, ses placements repliables en dessous. */
function groupedTable(results, alerts, links) {
  const rows = byOrganisme(results, (r) => r.placement).flatMap(([organisme, own, title]) => {
    // Repliée ou non, la ligne de l'organisme signale un retard parmi ses placements.
    const late = own.some((r) => isStale(alerts, r.placement));
    return foldGroup(`etab:${organisme}`, `${title} (${own.length})`,
      (button) => ({ ...(late && { lead: bulb(true) }), ...sumLine(withSite(button, links, organisme, title), own) }),
      own.map(placementLine(alerts)), { className: 'in-group', forced: filters.text !== '' }); // une recherche montre ce qu'elle trouve
  });
  if (results.length > 1) rows.push(totalLine(results));
  return cardTable(COLUMNS, rows, { empty: 'Aucun placement ne correspond.', lead: 'État' });
}

const TAXES = [['', 'non précisé'], ['brut', 'bruts (avant impôts)'], ['net', 'nets (après impôts)']];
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
  ${bankList(banks)}
  ${results.map((r) => {
    const id = esc(r.placement.id);
    return `<fieldset class="setting"><legend>${esc(label(r.placement))}</legend>
      <label>Type <select data-category="${id}">${options(sameText(CATEGORIES), r.placement.category)}</select></label>
      ${bankField(r.placement)}
      <label title="Les versements importés remontent à l’ouverture"><input type="checkbox" data-complete="${id}" ${r.complete ? 'checked' : ''} ${r.value === null ? 'disabled' : ''}> Historique complet</label>
      ${knownTaxes(r.placement) ? '' : `<label>Montants <select data-taxes="${id}">${options(TAXES, taxesOf(r.placement))}</select></label>`}
      <button class="danger" data-remove="${id}">Supprimer</button></fieldset>`;
  }).join('')}</section>`, (root) => bindSettings(root, actions));

const matching = (results) => results.filter((r) => (!filters.category || r.placement.category === filters.category)
  && (!filters.organisme || holderOf(r.placement) === filters.organisme)
  && normalize(label(r.placement)).includes(normalize(filters.text)));

/** « Liste placements » : seul le tableau est redessiné pendant la saisie. */
export function placementList(results, alerts, links) {
  const table = () => groupedTable(matching(results), alerts, links);
  const organismes = byOrganisme(results, (r) => r.placement).map(([name, , title]) => [name, title]);
  return filteredCard({
    prefix: 'f', filters, zone: 'rows', table,
    selects: [['category', 'Tous les types', sameText(CATEGORIES)], ['organisme', 'Tous les placements', organismes]],
    notes: [`${bulb(false)} à jour · ${bulb(true)} à mettre à jour (voir la cloche).`,
      'Cliquez sur un organisme pour replier ses placements. Pour changer le type d’un placement ou le supprimer, ouvrez-le.'],
  });
}
