// Choix des courbes tracées sur un graphique : une case à cocher par courbe possible, six couleurs au plus.
import { esc } from './format.js';

export const MAX_LINES = 6;
const views = new Map(); // courbes affichées, propres à chaque graphique

/** Chaque courbe garde sa couleur tant qu'elle reste affichée. */
function show(slots, id) {
  if (slots.size >= MAX_LINES || slots.has(id)) return;
  const used = new Set(slots.values());
  let color = 1;
  while (used.has(color)) color++;
  slots.set(id, color);
}

/**
 * La vue d'un graphique, « slots » : courbe → numéro de couleur. ids : les courbes qui existent encore ;
 * initial : celles à tracer, dans l'ordre, tant que l'utilisateur n'a rien choisi.
 */
export function curveView(key, ids, initial) {
  if (!views.has(key)) views.set(key, { slots: new Map(), touched: false });
  const view = views.get(key);
  const known = new Set(ids);
  for (const id of view.slots.keys()) if (!known.has(id)) view.slots.delete(id);
  if (!view.touched) {
    view.slots.clear();
    for (const id of initial) show(view.slots, id);
  }
  return view;
}

/** La case d'une courbe, avec sa couleur quand elle est tracée. */
export function curveBox(id, text, slots) {
  const on = slots.has(id);
  return `<label><input type="checkbox" data-id="${esc(id)}" ${on ? 'checked' : ''} ${!on && slots.size >= MAX_LINES ? 'disabled' : ''}>
    <span class="swatch" ${on ? `style="background:var(--s${slots.get(id)})"` : ''}></span>${esc(text)}</label>`;
}

/** zone : l'élément qui contient les cases de ce graphique. */
export function bindCurveBoxes(zone, view, rerender) {
  for (const box of zone.querySelectorAll('[data-id]')) {
    box.onchange = () => {
      view.touched = true;
      if (box.checked) show(view.slots, box.dataset.id);
      else view.slots.delete(box.dataset.id);
      rerender();
    };
  }
}
