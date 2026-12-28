// Où l'on est : titre de la page, chemin qui y mène et entrée du menu à signaler.
import { bankOf, holderOf, nameOf, orgTitle } from './banks.js';
import { PAGES, bankPath, orgPath } from './router.js';

const NAMED = {
  organisme: ({ name }, { placements }) => ({ title: orgTitle(placements, name), trail: ['Placements'], current: orgPath(name) }),
  banque: ({ name }) => ({ title: name, trail: ['Prêts'], current: bankPath(name) }),
  // Dans le menu, un placement est rangé sous son organisme, et un prêt sous sa banque.
  placement({ name }, { placements }) {
    const p = placements[name];
    return p ? { title: nameOf(p), trail: ['Placements', orgTitle(placements, holderOf(p))], current: orgPath(holderOf(p)) }
      : { title: 'Placement', trail: ['Placements'], current: orgPath(name) };
  },
  prets({ name }, { loans }) {
    const loan = loans?.[name];
    return loan ? { title: nameOf(loan), trail: ['Prêts', bankOf(loan)], current: bankPath(bankOf(loan)) }
      : { title: name, trail: ['Prêts'], current: orgPath(name) };
  },
};

export const placeOf = (route, state) => (route.name ? NAMED[route.page](route, state)
  : { title: PAGES[route.page], trail: [], current: `#/${route.page}` });
