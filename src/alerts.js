// Notifications : les placements dont les données sont trop anciennes. Partagé avec les pages du serveur.
import { holderOf, organismeCounts, orgTitle } from './banks.js';
import { addMonths, byDate } from './dates.js';
import { day, esc, todayIso } from './format.js';
import { memo } from './lists.js';
import { orgPath } from './router.js';

export const MAX_MONTHS = 18;
const DEFAULT_MONTHS = 3;

/** Le délai réglé pour un type de placement, en mois. */
export const delayOf = (state, type) => state.delays?.[type] ?? DEFAULT_MONTHS;
export const typeOf = (placement) => placement?.category ?? 'Autre';

const latest = (dates) => dates.reduce((m, date) => (date > m ? date : m), '');

/** organisme → (type → date de la dernière valeur ou opération connue, ou ''). Un seul passage sur les données. */
const lastDates = memo((state) => {
  const found = new Map();
  for (const placement of Object.values(state.placements)) {
    const organisme = holderOf(placement);
    if (!found.has(organisme)) found.set(organisme, new Map());
    found.get(organisme).set(typeOf(placement), '');
  }
  for (const r of [...state.values, ...state.flows]) {
    const placement = state.placements[r.id];
    const types = found.get(holderOf(placement));
    if (types && r.date > types.get(typeOf(placement))) types.set(typeOf(placement), r.date);
  }
  return found;
});

/** Date de la dernière donnée connue d'un organisme, ou ''. */
export const lastDataOf = (state, organisme) => latest([...(lastDates(state).get(organisme)?.values() ?? [])]);

/** La même date, en toutes lettres. */
export const lastData = (state, organisme) => {
  const date = lastDataOf(state, organisme);
  return date ? `dernière donnée : ${day(date)}` : 'aucune donnée';
};

/** Pour la page d'import : jusqu'où va chaque organisme. */
export const lastDataList = (state) => organismeCounts(state.placements)
  .map(([name, , title]) => `<li><a href="${orgPath(name)}">${esc(title)}</a> — ${lastData(state, name)}</li>`).join('');

/** Les organismes en retard, type par type (un organisme peut en avoir plusieurs), le plus ancien d'abord. */
export function staleData(state, today = todayIso()) {
  return [...lastDates(state)]
    .flatMap(([organisme, types]) => [...types].map(([type, date]) => ({ organisme, title: orgTitle(state.placements, organisme), type, date, months: delayOf(state, type) })))
    .filter(({ date, months }) => date && today > addMonths(date, months))
    .sort(byDate);
}

/** Vrai si une notification demande de mettre à jour ce placement. */
export const isStale = (alerts, p) => alerts.some((a) => a.organisme === holderOf(p) && a.type === typeOf(p));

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
  const items = alerts.map(({ organisme, title, type, date, months }) => `<li><a href="${base}${orgPath(organisme)}">${esc(title)}</a> (${esc(type)}) : dernière donnée le ${day(date)}, plus de ${months} mois</li>`);
  return `<details class="alerts"><summary title="Notifications" aria-label="Notifications : ${count}">${BELL}${count ? `<span class="badge">${count}</span>` : ''}</summary>
    <div class="panel"><strong>Notifications</strong>
    ${count ? `<p>Données à mettre à jour :</p><ul>${items.join('')}</ul>` : '<p>Aucune notification.</p>'}</div></details>`;
}
