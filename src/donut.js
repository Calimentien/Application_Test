// Anneau de répartition : parts cliquables, liste des montants à côté, détail au clic.
import { hideTip, showTip } from './charts.js';
import { eur, esc } from './format.js';
import { groupBy } from './lists.js';

const MAX_SLICES = 8; // autant que de couleurs
export const OTHERS = 'Autres';

/** Les parts de « rows » selon « key », de la plus grosse à la plus petite ; au-delà de huit, les plus petites forment « Autres ». */
export function slices(rows, key, value) {
  const list = [...groupBy(rows, (r) => r[key])]
    .map(([name, own]) => ({ name, rows: own, amount: own.reduce((sum, r) => sum + r[value], 0) }))
    .filter((s) => s.amount > 0).sort((a, b) => b.amount - a.amount);
  if (list.length <= MAX_SLICES) return list;
  const rest = list.slice(MAX_SLICES - 1);
  return [...list.slice(0, MAX_SLICES - 1), {
    name: OTHERS, others: true, rows: rest.flatMap((s) => s.rows), amount: rest.reduce((sum, s) => sum + s.amount, 0),
  }];
}

/** La couleur suit le nom d'un affichage à l'autre, tant qu'il y a assez de couleurs ; sinon le rang dans la vue. */
function colorOf(names, slice, rank) {
  if (slice.others) return 'var(--axis)';
  return `var(--s${(names.length > MAX_SLICES ? rank : names.indexOf(slice.name)) + 1})`;
}

const share = (amount, total) => `${Math.round((amount / total) * 100)} %`;
const point = (radius, angle) => `${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`;

/** Les secteurs et, hors de l'anneau, le pourcentage des parts assez grandes. */
function ring(list, total) {
  let start = -Math.PI / 2;
  return list.map((s, i) => {
    const end = start + Math.min(s.amount / total, 0.9999) * 2 * Math.PI;
    const middle = (start + end) / 2;
    const big = end - start > Math.PI ? 1 : 0;
    const path = `M${point(100, start)}A100 100 0 ${big} 1 ${point(100, end)}L${point(62, end)}A62 62 0 ${big} 0 ${point(62, start)}Z`;
    const [x, y] = point(116, middle).split(' ').map(Number);
    const label = s.amount / total < 0.05 ? '' : `<text x="${x}" y="${y + 4}" text-anchor="middle">${share(s.amount, total)}</text>`;
    start = end;
    return `<path data-slice="${i}" fill="${s.color}" d="${path}" data-x="${(6 * Math.cos(middle)).toFixed(1)}" data-y="${(6 * Math.sin(middle)).toFixed(1)}"/>${label}`;
  }).join('');
}

function legendLine(s, i, total, open) {
  const content = `<span class="swatch dot" style="background:${s.color}"></span><span class="name">${esc(s.name)}</span><b>${eur(s.amount)}</b><span class="muted">${share(s.amount, total)}</span>`;
  return `<li>${open ? `<button data-slice="${i}">${content}</button>` : `<div data-slice="${i}">${content}</div>`}</li>`;
}

/** Le contenu d'une carte : « view » décrit la vue choisie, « detail » le nom de la part ouverte ou null. */
function content(title, views, view, detail, list) {
  const total = list.reduce((sum, s) => sum + s.amount, 0);
  const canOpen = (s) => !detail && Boolean(view.then || s.others);
  return `<div class="donut-head"><h2>${title}</h2><span class="choice">${views
    .map((v, i) => `<button data-view="${i}" aria-pressed="${v === view}">${v.label}</button>`).join('')}</span></div>
    <p class="muted crumb">${detail ? `<button class="link" data-back>← Tout</button> ${esc(detail)}` : 'Cliquez sur une part pour voir son détail.'}</p>
    ${total ? `<div class="donut-body"><svg class="donut" viewBox="-136 -130 272 260" role="img" aria-label="${esc(`${title} : ${list.map((s) => `${s.name} ${share(s.amount, total)}`).join(', ')}`)}">
      ${ring(list, total)}<text class="strong total" y="0" text-anchor="middle">${eur(total)}</text><text y="18" text-anchor="middle">${view.unit}</text></svg>
      <ul>${list.map((s, i) => legendLine(s, i, total, canOpen(s))).join('')}</ul></div>` : `<p class="muted">Aucun montant à répartir.</p>`}`;
}

/** La part survolée se détache, les autres s'effacent. */
function highlight(el, index) {
  for (const path of el.querySelectorAll('path')) {
    const on = path.dataset.slice === index;
    path.classList.toggle('off', index !== null && !on);
    path.style.transform = on && el.querySelectorAll('path').length > 1 ? `translate(${path.dataset.x}px, ${path.dataset.y}px)` : '';
  }
  for (const line of el.querySelectorAll('li > [data-slice]')) line.classList.toggle('on', line.dataset.slice === index);
}

function bindSlice(el, node, slice, total, open) {
  const index = node.dataset.slice;
  const leave = () => { highlight(el, null); hideTip(); };
  node.onpointerenter = node.onfocus = () => highlight(el, index);
  node.onpointerleave = node.onblur = leave;
  if (node.tagName === 'path') node.onpointermove = (e) => showTip(e, `${slice.name}\n${eur(slice.amount)} · ${share(slice.amount, total)}`);
  if (open) node.onclick = () => { leave(); open(slice); };
}

/**
 * Dessine la carte dans « el » et la redessine à chaque choix.
 * views : [{label, unit, rows, key, value, then}] — « then » est le découpage montré au clic sur une part.
 * memory : {view} retient le découpage choisi d'un affichage de la page à l'autre.
 */
export function donutCard(el, title, views, memory) {
  let detail = null; // {name, rows, key}
  const draw = (focus) => {
    const view = views[memory.view] ?? views[0];
    const key = detail?.key ?? view.key;
    const names = [...new Set(view.rows.map((r) => r[key]))].sort((a, b) => a.localeCompare(b, 'fr'));
    const list = slices(detail?.rows ?? view.rows, key, view.value).map((s, i) => ({ ...s, color: colorOf(names, s, i) }));
    el.innerHTML = content(title, views, view, detail?.name, list);
    const total = list.reduce((sum, s) => sum + s.amount, 0);
    const open = (s) => { detail = { name: s.name, rows: s.rows, key: s.others ? view.key : view.then }; draw('[data-back]'); };
    for (const node of el.querySelectorAll('[data-slice]')) {
      const slice = list[node.dataset.slice];
      bindSlice(el, node, slice, total, !detail && (view.then || slice.others) ? open : null);
    }
    for (const button of el.querySelectorAll('[data-view]')) {
      button.onclick = () => { memory.view = Number(button.dataset.view); detail = null; draw(`[data-view="${memory.view}"]`); };
    }
    const back = el.querySelector('[data-back]');
    if (back) back.onclick = () => { detail = null; draw('li button'); };
    if (focus) el.querySelector(focus)?.focus(); // le bouton utilisé a été redessiné
  };
  draw();
}
