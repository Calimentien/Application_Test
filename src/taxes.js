// Un rendement est « net » quand les impôts et prélèvements sont déjà déduits, « brut » sinon.
import { pct } from './format.js';
import { formatOf } from './formats/index.js';

// Les exports reconnus disent ce qu'ils contiennent ; pour les autres placements, l'utilisateur le précise.
export function knownTaxes({ organisme, name }) {
  const taxes = formatOf(organisme)?.taxes;
  return (typeof taxes === 'function' ? taxes(name) : taxes) || '';
}
export const taxesOf = (placement) => knownTaxes(placement) || placement.taxes || '';

/** La mention d'un taux calculé sur plusieurs placements. */
export function basisOf(results) {
  const found = new Set(results.map((r) => taxesOf(r.placement)));
  if (found.has('') || !found.size) return 'brut/net ?';
  return found.size > 1 ? 'brut + net' : [...found][0];
}

/** Un taux suivi de sa mention, en HTML. */
export const rateHtml = (rate, basis) => (rate === null || rate === undefined ? pct(rate) : `<span>${pct(rate)} <small class="muted">${basis}</small></span>`);
