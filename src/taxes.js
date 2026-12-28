// Un rendement est « net » quand les impôts et prélèvements sont déjà déduits, « brut » sinon.
import { pct } from './format.js';

// Ce que contiennent les exports reconnus. Pour les autres placements, l'utilisateur le précise.
const KNOWN = { 'Bienprêter': 'net', Swaper: 'brut', PeerBerry: 'brut', Hive5: 'brut', 'La Première Brique': 'brut' };

export const isKnownOrganisme = (organisme) => Object.hasOwn(KNOWN, organisme);
export const taxesOf = (placement) => (isKnownOrganisme(placement.organisme) ? KNOWN[placement.organisme] : placement.taxes || '');

/** La mention d'un taux calculé sur plusieurs placements. */
export function basisOf(results) {
  const found = new Set(results.map((r) => taxesOf(r.placement)));
  if (found.has('') || !found.size) return 'brut/net ?';
  return found.size > 1 ? 'brut + net' : [...found][0];
}

/** Un taux suivi de sa mention, en HTML. */
export const rateHtml = (rate, basis) => (rate === null || rate === undefined ? pct(rate) : `<span>${pct(rate)} <small class="muted">${basis}</small></span>`);
