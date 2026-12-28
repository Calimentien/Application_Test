// Navigation par ancre (#/page), compatible avec les deux hébergements.
export const PAGES = {
  accueil: 'Accueil',
  synthese: 'Synthèse',
  comparaison: 'Comparaison',
  placements: 'Liste placements',
  prets: 'Liste prêts',
  import: 'Importer',
  donnees: 'Exporter / Restaurer',
  notifications: 'Notifications',
};

export function routeOf(hash) {
  const [page, ...rest] = hash.replace(/^#\/?/, '').split('/');
  if ((page === 'organisme' || page === 'prets') && rest.length) {
    try { return { page, name: decodeURIComponent(rest.join('/')) }; } catch { return { page: 'accueil' }; }
  }
  return { page: Object.hasOwn(PAGES, page) ? page : 'accueil' };
}

export const orgPath = (organisme) => `#/organisme/${encodeURIComponent(organisme)}`;
export const loanPath = (name) => `#/prets/${encodeURIComponent(name)}`;
