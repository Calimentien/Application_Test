// Le menu latéral, commun à l'application et aux pages du serveur.
import { esc } from './format.js';
import { byBank } from './banks.js';
import { PAGES, bankPath, orgPath } from './router.js';

/**
 * base : préfixe des liens de l'application (« / » depuis une page du serveur) ; current : le lien de la page affichée ;
 * logout : le bouton de déconnexion, propre à chaque côté.
 */
export function menu({ base = '', current, organismes, prets, canWrite, remote, admin, logout = '', isOpen = () => true }) {
  const item = (href, text) => `<a href="${href}" ${href === current ? 'aria-current="page"' : ''}>${esc(text)}</a>`;
  const page = (id) => item(`${base}#/${id}`, PAGES[id]);
  const fold = (key, title, content) => `<details data-fold="${key}" ${isOpen(key, true) ? 'open' : ''}><summary class="group">${title}</summary>${content}</details>`;
  const list = (items) => items.join('') || '<span class="muted">&nbsp;&nbsp;Aucun</span>';
  return [
    page('accueil'),
    fold('menu-global', 'Global', ['synthese', 'comparaison', 'placements', 'prets'].map(page).join('')),
    fold('menu-organismes', 'Placements', list(organismes.map(([o, n, title]) => item(base + orgPath(o), `${title} (${n})`)))),
    fold('menu-prets', 'Prêts', list(byBank(Object.values(prets)).map(([bank, loans]) => item(base + bankPath(bank), `${bank} (${loans.length})`)))),
    canWrite ? fold('menu-gestion', 'Gestion des données', page('import') + page('donnees')) : '',
    remote || canWrite ? fold('menu-compte', 'Administration', [
      admin && remote ? item('/admin', 'Gestion utilisateurs') + item('/activites', 'Activités') : '',
      canWrite ? page('notifications') : '',
      remote ? item('/compte', 'Mon mot de passe') + logout : '',
    ].join('')) : '',
  ].join('\n');
}
