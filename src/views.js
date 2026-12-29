// Les pages de l'application. Chacune reçoit le contexte et renvoie son contenu (voir « block » dans ui.js).
import { lastData, staleData } from './alerts.js';
import { alertSettings } from './alertview.js';
import { accountDetails } from './accountview.js';
import { NO_BANK, holderOf, knownBanks, orgTitle } from './banks.js';
import { bindTips, measure } from './charts.js';
import { allocation, comparison, history, typeChoice } from './comparison.js';
import { PART_END, bindFolds, partStart } from './fold.js';
import { day } from './format.js';
import { home } from './home.js';
import { loanComparison, loanSynthesis } from './loanoverview.js';
import { bankPage, loanList } from './loantable.js';
import { loanPage } from './loanviews.js';
import { siteLine } from './links.js';
import { analyseAll } from './perf.js';
import { placementList, placementSettings, placementTable, placementTiles } from './placementviews.js';
import { repartition } from './repartition.js';
import { monthlySection, synthesis } from './synthese.js';
import { emptyCard, renameLine, stack } from './ui.js';

const NONE = emptyCard('Aucun placement ici pour le moment.');

/** Synthèse et comparaison ont une partie « Placements » et une partie « Prêts », repliables. */
function twoParts(page, placements, loans) {
  const part = (key, title, content) => stack(partStart(`partie:${page}:${key}`, title), content, PART_END);
  return stack(part('placements', 'Placements', placements), part('prets', 'Prêts', loans));
}

function comparePage({ state, results, rerender }) {
  const { type, choice, own } = typeChoice(results, rerender);
  const placements = own.length
    ? stack(choice, comparison(`type:${type}`, own, rerender), history(state, own), allocation(own)) : NONE;
  return twoParts('comparaison', placements, loanComparison(state));
}

const table = (state, own, title, note = '') => `<section class="card"><h2>${title}</h2>${placementTable(own, staleData(state), { short: true })}${note}</section>`;

/** « date » : jusqu'où vont les données de cette page, puis les totaux. */
const intro = (date, own) => `<p class="muted">${date[0].toUpperCase()}${date.slice(1)}</p>${placementTiles(own)}`;
const curves = ({ state, route, rerender }, own) => stack(history(state, own), monthlySection(own), comparison(route.name, own, rerender));
const details = (own) => own.map((r) => accountDetails(r.placement)).join('');
const renaming = ({ readOnly }, [{ placement }]) => (readOnly ? '' : renameLine('placement', placement.id, placement));
const site = ({ readOnly, state }, organisme) => siteLine(state.links, organisme, { title: orgTitle(state.placements, organisme), readOnly });
const settings = ({ readOnly, actions, state }, own) => (readOnly ? '' : placementSettings(own, actions, knownBanks(state)));

/** Comme pour une banque et ses prêts : avec plusieurs placements, l'organisme les résume et chacun a sa page. */
function organismePage(context) {
  const { state, route: { name } } = context;
  const own = context.results.filter((r) => holderOf(r.placement) === name);
  if (!own.length) return NONE;
  const top = intro(lastData(state, name), own);
  if (own.length > 1) {
    return stack(site(context, name), top, table(state, own, 'Mes placements dans cet établissement',
      '<p class="muted">Ouvrez un placement pour voir son détail, changer son type ou le supprimer.</p>'), curves(context, own));
  }
  return stack(renaming(context, own), site(context, name), top, details(own), curves(context, own), table(state, own, 'Placements'), settings(context, own));
}

function placementPage(context) {
  const own = context.results.filter((r) => r.placement.id === context.route.name);
  if (!own.length) return NONE;
  return stack(renaming(context, own), site(context, holderOf(own[0].placement)), intro(`dernière donnée : ${day(own[0].date)}`, own), details(own), curves(context, own), settings(context, own));
}

const PAGES = {
  accueil: home,
  synthese: ({ state, results }) => stack(repartition(state, results),
    twoParts('synthese', results.length ? synthesis(results) : NONE, loanSynthesis(state))),
  comparaison: comparePage,
  placements: ({ state, results }) => (results.length ? placementList(results, staleData(state), state.links) : NONE),
  organisme: organismePage,
  placement: placementPage,
  prets: (context) => (context.route.name ? loanPage(context) : loanList(context)),
  banque: ({ state, route: { name }, readOnly }) => stack(siteLine(state.links, name === NO_BANK ? '' : name, { readOnly }), bankPage(state, name)),
  notifications: ({ state, actions }) => alertSettings(state, actions.delay),
};

/** context : { state, route, actions, readOnly } */
export function renderView(root, context) {
  const rerender = () => renderView(root, context);
  measure(root);
  const page = stack(PAGES[context.route.page]({ ...context, results: analyseAll(context.state), rerender }));
  root.innerHTML = page.html;
  page.draw(root);
  bindFolds(root);
  bindTips(root);
}
