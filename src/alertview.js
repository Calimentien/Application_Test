// Page « Notifications » : le délai de chaque type de placement.
import { MAX_MONTHS, delayOf, typeOf } from './alerts.js';
import { esc } from './format.js';
import { CATEGORIES } from './import.js';
import { block } from './ui.js';

/** save(type, mois) enregistre le réglage ; la page est alors redessinée. */
export function alertSettings(state, save) {
  const placements = Object.values(state.placements);
  const rows = CATEGORIES.map((type) => {
    const options = Array.from({ length: MAX_MONTHS }, (_, i) => i + 1)
      .map((n) => `<option value="${n}" ${n === delayOf(state, type) ? 'selected' : ''}>${n} mois</option>`);
    const names = [...new Set(placements.filter((p) => typeOf(p) === type).map((p) => p.organisme))];
    return `<label class="delay"><span><strong>${esc(type)}</strong>
      <span class="muted">${names.length ? names.map(esc).join(', ') : 'Aucun placement'}</span></span>
      <select data-type="${esc(type)}" aria-label="Délai pour ${esc(type)}">${options.join('')}</select></label>`;
  });
  return block(`<section class="card delays"><p class="muted">La cloche signale un placement quand sa dernière donnée est plus ancienne que le délai de son type, de 1 à ${MAX_MONTHS} mois.</p>
    ${rows.join('')}</section>`, (root) => {
    for (const select of root.querySelectorAll('select[data-type]')) {
      select.onchange = () => {
        const { type } = select.dataset;
        save(type, Number(select.value));
        root.querySelector(`select[data-type="${type}"]`).focus(); // pour continuer au clavier
      };
    }
  });
}
