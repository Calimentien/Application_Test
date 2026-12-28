// Accueil : salut, totaux et cartes par établissement, ce qu'il reste à faire.
import { lastData } from './alerts.js';
import { byOrganisme } from './banks.js';
import { days } from './dates.js';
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
  return projectCard(orgPath(name), name, `${own.length} placement(s) · ${lastData(state, name)}`, eur(total.value),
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
    .map(([p, text]) => `<li><a href="${orgPath(p.organisme)}">${esc(label(p))}</a> : ${text}</li>`);
}

const activity = (imports = []) => imports.slice(-RECENT).reverse().map(({ file, organisme, at }) => `<li><strong>${esc(file)}</strong>
  <span class="muted">${organisme ? `${esc(organisme)} · ` : ''}${new Date(at).toLocaleDateString('fr-FR')}</span></li>`);

const listCard = (title, items, none) => `<section class="card"><h2>${title}</h2>${
  items.length ? `<ul class="list">${items.join('')}</ul>` : `<p class="muted">${none}</p>`}</section>`;

/** Une catégorie : ses vignettes de totaux, puis ses cartes. */
const category = (title, tiles, cards) => `<h2 class="section">${title}</h2>${tiles}<div class="projects">${cards}</div>`;

const welcome = (readOnly) => `<div class="card empty"><h2>Bienvenue</h2><p>Aucun placement pour le moment.</p>
  ${readOnly ? '' : '<p><a class="button primary" href="#/import">Importer un premier fichier</a> <a class="button" href="#/donnees">Voir des données d’exemple</a></p>'}</div>`;

export function home({ state, results, readOnly, user }) {
  const loans = loanHome(state);
  const content = !results.length && !loans ? welcome(readOnly) : `
    ${results.length ? category('Mes placements', placementTiles(results), placementCards(state, results)) : ''}
    ${loans ? category('Mes prêts', loans.tiles, loans.cards) : ''}
    <div class="columns">${listCard('À faire', todoList(results), 'Tout est à jour.')}
      ${listCard('Activité récente', activity(state.imports), 'Aucun fichier importé.')}</div>`;
  return `<div class="home"><p class="greeting">Bonjour${user ? ` ${esc(user)}` : ''}</p>${content}</div>`;
}
