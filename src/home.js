// Accueil : les placements, les prêts puis les activités, en parties repliables comme dans la synthèse.
import { lastData } from './alerts.js';
import { byOrganisme, holderOf, titleOf } from './banks.js';
import { days } from './dates.js';
import { PART_END, partStart } from './fold.js';
import { esc, eur, pct, sign, todayIso } from './format.js';
import { loanHome } from './loanoverview.js';
import { totals } from './perf.js';
import { label, placementTiles } from './placementviews.js';
import { orgPath } from './router.js';
import { basisOf } from './taxes.js';
import { projectCard } from './ui.js';

const STALE_DAYS = 45;
const RECENT = 6;

const placementCards = (state, results) => byOrganisme(results, (r) => r.placement).map(([name, own]) => {
  const total = totals(own);
  const basis = total.rate === null ? '' : ` (${basisOf(own)})`;
  return projectCard(orgPath(name), titleOf(name, own.map((r) => r.placement)), `${own.length} placement(s) · ${lastData(state, name)}`, eur(total.value),
    `<span class="${sign(total.rate)}">${pct(total.rate)} par an${basis}</span>`);
}).join('');

/** Ce qu'il faut actualiser pour ce placement, ou null. */
function reminder(r, today) {
  if (r.value === null) return 'aucune valeur connue.';
  if (r.pending) return 'des opérations sont postérieures à la dernière valeur.';
  const age = days(r.date, today);
  return age > STALE_DAYS ? `dernière valeur il y a ${age} jours.` : null;
}

function todoList(results) {
  const today = todayIso();
  return results.map((r) => [r.placement, reminder(r, today)]).filter(([, text]) => text)
    .map(([p, text]) => `<li><a href="${orgPath(holderOf(p))}">${esc(label(p))}</a> : ${text}</li>`);
}

const activity = (imports = []) => imports.slice(-RECENT).reverse().map(({ file, organisme, at }) => `<li><strong>${esc(file)}</strong>
  <span class="muted">${organisme ? `${esc(organisme)} · ` : ''}${new Date(at).toLocaleDateString('fr-FR')}</span></li>`);

const listCard = (title, items, none) => `<section class="card"><h3>${title}</h3>${
  items.length ? `<ul class="list">${items.join('')}</ul>` : `<p class="muted">${none}</p>`}</section>`;

const part = (key, title, content) => `${partStart(`partie:accueil:${key}`, title)}${content}${PART_END}`;

/** Placements ou prêts : la synthèse (vignettes de totaux), puis la liste (cartes). */
const category = (title, what, tiles, cards) => part(what, title, `<h3>Synthèse des ${what}</h3>${tiles}
  <h3>Liste des ${what}</h3><div class="projects">${cards}</div>`);

const activities = (state, results) => part('activites', 'Activités', `<div class="columns">${listCard('À faire', todoList(results), 'Tout est à jour.')}
  ${listCard('Activités récentes', activity(state.imports), 'Aucun fichier importé.')}</div>`);

const welcome = (readOnly) => `<div class="card empty"><h2>Bienvenue</h2><p>Aucun placement pour le moment.</p>
  ${readOnly ? '' : '<p><a class="button primary" href="#/import">Importer un premier fichier</a> <a class="button" href="#/donnees">Voir des données d’exemple</a></p>'}</div>`;

export function home({ state, results, readOnly }) {
  const loans = loanHome(state);
  const content = !results.length && !loans ? welcome(readOnly) : `
    ${results.length ? category('Mes placements', 'placements', placementTiles(results), placementCards(state, results)) : ''}
    ${loans ? category('Mes prêts', 'prêts', loans.tiles, loans.cards) : ''}
    ${activities(state, results)}`;
  return `<div class="home">${content}</div>`;
}
