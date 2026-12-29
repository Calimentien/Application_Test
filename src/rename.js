// Les actions sur un placement ou un prêt : renommer, saisir le site de son organisme. Boutons des pages et clic droit.
import { holderOf, nameOf, organismeCounts, orgTitle } from './banks.js';
import { askName, askSite } from './dialogs.js';
import { normalize } from './import.js';
import { linkOf } from './links.js';
import { routeOf } from './router.js';
import { renameItem, setSite } from './store.js';

const KINDS = {
  placement: { list: 'placements', what: 'ce placement' },
  prets: { list: 'loans', what: 'ce prêt' },
};

/** Le nom est-il déjà pris ? Par un autre placement du même organisme, ou par un autre prêt. */
export function nameTaken(state, kind, key, name) {
  const items = state[KINDS[kind].list] ?? {};
  const wanted = normalize(name);
  // Un compte au nom de son organisme s'affiche seul : son nom ne doit pas être celui d'un autre organisme.
  const item = items[key];
  if (kind === 'placement' && item.name === holderOf(item)
    && organismeCounts(items).some(([org, , title]) => org !== holderOf(item) && normalize(title) === wanted)) return true;
  return Object.entries(items).some(([other, item]) => other !== key
    && (kind === 'prets' || holderOf(item) === holderOf(items[key]))
    && [item.name, nameOf(item)].some((used) => normalize(used) === wanted));
}

/** Un organisme qui ne fait qu'un avec son compte le désigne : menu, carte, tableau ou titre. */
function accountOf(placements, organisme) {
  const own = Object.entries(placements).filter(([, p]) => holderOf(p) === organisme);
  return own.length === 1 && own[0][1].name === organisme ? { kind: 'placement', key: own[0][0] } : null;
}

/** {kind, key} de ce qui est désigné par cet élément, ou null. */
function targetOf(element, placements) {
  const button = element.closest?.('[data-rename]');
  if (button) return { kind: button.dataset.rename, key: button.dataset.key };
  const link = element.closest?.('#view a[href^="#/"], #sidebar a[href^="#/"]');
  // Sur la page d'un placement ou d'un prêt, son titre le désigne aussi.
  const hash = link ? link.getAttribute('href') : element.closest?.('#title') && location.hash;
  const { page, name } = routeOf(hash || '');
  if (page === 'organisme') return accountOf(placements, name);
  return Object.hasOwn(KINDS, page) && name ? { kind: page, key: name } : null;
}

const closeMenu = () => document.getElementById('context-menu')?.remove();

/** entries : [[texte, action]]. */
function showMenu(x, y, origin, entries) {
  closeMenu();
  const menu = document.createElement('div');
  menu.id = 'context-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = entries.map(([text]) => `<button role="menuitem">${text}</button>`).join('');
  document.body.append(menu);
  menu.style.left = `${Math.min(x, window.innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(y, window.innerHeight - menu.offsetHeight - 8)}px`;
  const buttons = [...menu.children];
  buttons.forEach((button, i) => { button.onclick = () => { closeMenu(); entries[i][1](); }; });
  menu.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step && e.key !== 'Escape' && e.key !== 'Tab') return;
    e.preventDefault();
    if (step) buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus();
    else { closeMenu(); origin.focus(); }
  };
  buttons[0].focus();
}

/** app : { state(), canRename(), save(next, message) } */
export function bindRename(app) {
  const exists = (target) => target && Object.hasOwn(app.state()[KINDS[target.kind].list] ?? {}, target.key);
  const rename = async ({ kind, key }) => {
    const item = app.state()[KINDS[kind].list][key];
    const answer = await askName(KINDS[kind].what, nameOf(item), item.name, (name) => nameTaken(app.state(), kind, key, name));
    if (!answer) return;
    const libelle = answer.name === item.name ? '' : answer.name;
    app.save(renameItem(app.state(), kind, key, libelle), `« ${nameOf(item)} » s’appelle maintenant « ${libelle || item.name} ».`);
  };
  const editSite = async (organisme) => {
    const title = orgTitle(app.state().placements, organisme);
    const current = linkOf(app.state().links, organisme) ?? '';
    const answer = await askSite(title, current);
    if (!answer || answer.url === current) return;
    app.save(setSite(app.state(), organisme, answer.url), `Site web de « ${title} » ${answer.url ? 'enregistré' : 'retiré'}.`);
  };
  /** Ce que propose le clic droit ; un prêt sans organisme n'a pas de site à saisir. */
  const entries = (target) => {
    const item = app.state()[KINDS[target.kind].list][target.key];
    const organisme = target.kind === 'placement' ? holderOf(item) : item.organisme;
    return [['Renommer', () => rename(target)],
      ...(organisme ? [[`${linkOf(app.state().links, organisme) ? 'Modifier' : 'Ajouter'} le site web`, () => editSite(organisme)]] : [])];
  };
  document.addEventListener('contextmenu', (e) => {
    closeMenu();
    const target = targetOf(e.target, app.state().placements);
    if (!app.canRename() || !exists(target)) return; // ailleurs : le menu habituel du navigateur
    e.preventDefault();
    showMenu(e.clientX, e.clientY, e.target, entries(target));
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#context-menu')) closeMenu();
    const button = e.target.closest('button[data-rename]');
    if (button) rename(targetOf(button, app.state().placements));
    const site = e.target.closest('button[data-site]');
    if (site) editSite(site.dataset.site);
  });
  window.addEventListener('hashchange', closeMenu);
  window.addEventListener('scroll', closeMenu, true);
}
