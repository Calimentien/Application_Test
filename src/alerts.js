// Notifications : les organismes dont les données sont trop anciennes. Partagé avec les pages du serveur.
import { day, esc, todayIso } from './format.js';
import { orgPath } from './router.js';

const STALE_MONTHS = 3;

/** Date de la dernière valeur ou opération connue d'un organisme, ou '' s'il n'y en a pas. */
export const lastDataOf = (state, organisme) => [...state.values, ...state.flows]
  .reduce((m, r) => (r.date > m && state.placements[r.id]?.organisme === organisme ? r.date : m), '');

/** La même date, quelques mois plus tard ; le 30 novembre + 3 mois donne le dernier jour de février. */
function addMonths(iso, months) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Les organismes dont la dernière donnée a plus de trois mois, le plus ancien d'abord. */
export const staleData = (state, today = todayIso()) => [...new Set(Object.values(state.placements).map((p) => p.organisme))]
  .map((organisme) => ({ organisme, date: lastDataOf(state, organisme) }))
  .filter(({ date }) => date && today > addMonths(date, STALE_MONTHS))
  .sort((a, b) => a.date.localeCompare(b.date));

const BELL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';

/** La cloche de la barre du haut et sa liste. base : préfixe des liens (« / » depuis une page du serveur). */
export function bell(alerts, base = '') {
  const count = alerts.length;
  const items = alerts.map(({ organisme, date }) => `<li><a href="${base}${orgPath(organisme)}">${esc(organisme)}</a> : dernière donnée le ${day(date)}</li>`);
  return `<details class="alerts"><summary title="Notifications" aria-label="Notifications : ${count}">${BELL}${count ? `<span class="badge">${count}</span>` : ''}</summary>
    <div class="panel"><strong>Notifications</strong>
    ${count ? `<p>Données de plus de ${STALE_MONTHS} mois, à mettre à jour :</p><ul>${items.join('')}</ul>` : '<p>Aucune notification.</p>'}</div></details>`;
}
