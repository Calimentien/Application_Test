// Navigation par ancre (#/page), compatible avec les deux hébergements.
export const PAGES = {
  accueil: 'Accueil',
  synthese: 'Synthèse',
  comparaison: 'Compare placements',
  placements: 'Liste placements',
  prets: 'Liste prêts',
  import: 'Importer',
  donnees: 'Exporter / Restaurer',
  notifications: 'Notifications',
};

export function routeOf(hash) {
  const [page, ...rest] = hash.replace(/^#\/?/, '').split('/');
  if (['organisme', 'placement', 'banque', 'prets'].includes(page) && rest.length) {
    try { return { page, name: decodeURIComponent(rest.join('/')) }; } catch { return { page: 'accueil' }; }
  }
  return { page: Object.hasOwn(PAGES, page) ? page : 'accueil' };
}

export const orgPath = (organisme) => `#/organisme/${encodeURIComponent(organisme)}`;
export const placementPath = (id) => `#/placement/${encodeURIComponent(id)}`;
export const bankPath = (bank) => `#/banque/${encodeURIComponent(bank)}`;
export const loanPath = (name) => `#/prets/${encodeURIComponent(name)}`;
