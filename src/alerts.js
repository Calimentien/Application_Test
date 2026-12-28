// Notifications : les placements dont les données sont trop anciennes. Partagé avec les pages du serveur.
import { day, esc, todayIso } from './format.js';
import { orgPath } from './router.js';

export const MAX_MONTHS = 18;
const DEFAULT_MONTHS = 3;

/** Le délai réglé pour un type de placement, en mois. */
export const delayOf = (state, type) => state.delays?.[type] ?? DEFAULT_MONTHS;
const typeOf = (placement) => placement?.category ?? 'Autre';

/** Date de la dernière valeur ou opération connue d'un organisme (pour un type, s'il est donné), ou ''. */
export const lastDataOf = (state, organisme, type) => [...state.values, ...state.flows].reduce((m, r) => {
  const p = state.placements[r.id];
  return r.date > m && p?.organisme === organisme && (type === undefined || typeOf(p) === type) ? r.date : m;
}, '');

/** La même date, quelques mois plus tard ; le 30 novembre + 3 mois donne le dernier jour de février. */
function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Les organismes en retard, type par type (un organisme peut en avoir plusieurs), le plus ancien d'abord. */
export function staleData(state, today = todayIso()) {
  const groups = new Map(Object.values(state.placements).map((p) => [`${p.organisme}|${typeOf(p)}`, { organisme: p.organisme, type: typeOf(p) }]));
  return [...groups.values()]
    .map((g) => ({ ...g, date: lastDataOf(state, g.organisme, g.type), months: delayOf(state, g.type) }))
    .filter(({ date, months }) => date && today > addMonths(date, months))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Vrai si une notification demande de mettre à jour ce placement. */
export const isStale = (alerts, p) => alerts.some((a) => a.organisme === p.organisme && a.type === typeOf(p));

// Ampoule : verte à jour, rouge avec un point d'exclamation sinon (pour ne pas reposer sur la seule couleur).
const bulbSvg = (mark) => `<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2zM8.5 18.5h7V20h-7zM10 21h4v1.5h-4z"/>${mark}</svg>`;
export function bulb(stale) {
  const text = stale ? 'Données à mettre à jour' : 'Données à jour';
  return `<span class="bulb ${stale ? 'neg' : 'pos'}" role="img" aria-label="${text}" title="${text}">${bulbSvg(stale ? '<path class="mark" d="M11 5h2v6h-2zM11 12.3h2v2h-2z"/>' : '')}</span>`;
}

const BELL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';

/** La cloche de la barre du haut et sa liste. base : préfixe des liens (« / » depuis une page du serveur). */
export function bell(alerts, base = '') {
  const count = alerts.length;
  const items = alerts.map(({ organisme, type, date, months }) => `<li><a href="${base}${orgPath(organisme)}">${esc(organisme)}</a> (${esc(type)}) : dernière donnée le ${day(date)}, plus de ${months} mois</li>`);
  return `<details class="alerts"><summary title="Notifications" aria-label="Notifications : ${count}">${BELL}${count ? `<span class="badge">${count}</span>` : ''}</summary>
    <div class="panel"><strong>Notifications</strong>
    ${count ? `<p>Données à mettre à jour :</p><ul>${items.join('')}</ul>` : '<p>Aucune notification.</p>'}</div></details>`;
}
