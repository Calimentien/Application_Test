// Bulle d'aide et barres horizontales. Les courbes sont dans linechart.js.
import { esc, pct } from './format.js';

// Les graphiques sont dessinés à la largeur réelle de la page, pour que le texte reste lisible.
let available = 280;
export const width = () => available;
/** À appeler une fois avant de dessiner une page : lire la largeur entre deux dessins obligerait le navigateur à tout remettre en page. */
export const measure = (root) => { available = Math.max(280, root.clientWidth - 34); };
const tip = () => document.getElementById('tooltip');

export function showTip(event, text) {
  const el = tip();
  el.textContent = text;
  el.hidden = false;
  el.style.left = `${Math.min(event.clientX + 14, window.innerWidth - el.offsetWidth - 8)}px`;
  el.style.top = `${event.clientY + 14}px`;
}
export const hideTip = () => { tip().hidden = true; };

/** Barres horizontales ; gère les valeurs négatives. rows : [{label, value, text, color, tip}] */
export function barChart(rows) {
  const W = width();
  const narrow = W < 600; // sur téléphone, le nom passe au-dessus de la barre
  const rowH = narrow ? 48 : 30;
  const left = narrow ? 0 : 260;
  const right = 70;
  const chars = Math.floor((narrow ? W : left) / 7.2);
  const min = Math.min(0, ...rows.map((r) => r.value));
  const max = Math.max(0, ...rows.map((r) => r.value));
  const pad = min < 0 ? 56 : 0;
  const x = (v) => left + pad + ((v - min) / (max - min || 1)) * (W - left - right - pad);
  const zero = x(0);
  const body = rows.map((r, i) => {
    const y = i * rowH + (narrow ? 24 : 6);
    const end = x(r.value);
    const w = Math.abs(end - zero);
    const radius = Math.min(4, w);
    const dir = r.value >= 0 ? 1 : -1;
    const path = `M${zero},${y}H${end - dir * radius}Q${end},${y} ${end},${y + radius}V${y + 18 - radius}Q${end},${y + 18} ${end - dir * radius},${y + 18}H${zero}Z`;
    const label = r.label.length > chars ? `${r.label.slice(0, chars - 1)}…` : r.label;
    return `<g data-tip="${esc(r.tip)}"><rect x="0" y="${i * rowH}" width="${W}" height="${rowH}" fill="transparent"/>
      <text class="strong" x="${narrow ? 0 : left - 10}" y="${narrow ? y - 7 : y + 13}" text-anchor="${narrow ? 'start' : 'end'}">${esc(label)}</text>
      <path d="${path}" fill="${r.color}"/>
      <text x="${end + dir * 6}" y="${y + 13}" text-anchor="${dir > 0 ? 'start' : 'end'}">${esc(r.text)}</text></g>`;
  }).join('');
  const h = rows.length * rowH + 4;
  return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(rows.map((r) => `${r.label} : ${r.text}`).join(', '))}">${body}<line x1="${zero}" x2="${zero}" y1="0" y2="${h}" stroke="var(--axis)"/></svg>`;
}

/** Des rendements annualisés, du meilleur au moins bon. rows : [{label, rate, basis, period?}], basis : « net » ou « brut ». */
export function rateChart(rows) {
  const known = rows.filter((r) => r.rate !== null).sort((a, b) => b.rate - a.rate);
  return known.length ? barChart(known.map(({ label, rate, basis, period = '' }) => ({
    label, value: rate, text: `${pct(rate)} ${basis}`, color: rate >= 0 ? 'var(--s1)' : 'var(--s8)', tip: `${label}\n${pct(rate)} par an (${basis})${period}`,
  }))) : '<p class="muted">Pas encore assez d’historique.</p>';
}

/** Les éléments marqués « data-tip » montrent leur bulle au survol. */
export function bindTips(root) {
  for (const el of root.querySelectorAll('[data-tip]')) {
    el.addEventListener('pointermove', (e) => showTip(e, el.dataset.tip));
    el.addEventListener('pointerleave', hideTip);
  }
}
