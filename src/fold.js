// Parties repliables et listes filtrées. Ce qui est replié est retenu dans ce navigateur.
import { esc } from './format.js';
import { block, options, stack } from './ui.js';

export function isOpen(key, byDefault) {
  const saved = localStorage.getItem(`pli:${key}`);
  return saved === null ? byDefault : saved === '1';
}

const openAttr = (key, byDefault) => (isOpen(key, byDefault) ? 'open' : '');

/** Grande partie d'une page : un séparateur, puis son titre qui la replie. */
export const part = (key, title, content) => stack(
  `<details class="part" data-fold="partie:${key}" ${openAttr(`partie:${key}`, true)}><summary><h2>${title}</h2></summary>`, content, '</details>');

/** Une carte repliée tant qu'on ne l'ouvre pas. */
export const foldedCard = (key, title, content) => `<details class="card fold" data-fold="${esc(key)}" ${openAttr(key, false)}><summary><h2>${title}</h2></summary>${content}</details>`;

/**
 * Lignes d'un « cardTable » : un titre qui replie les lignes de son groupe. line(bouton) : la ligne de titre ;
 * forced : ouvert quoi qu'il arrive.
 */
export function foldGroup(key, title, line, rows, { className, forced = false }) {
  const open = forced || isOpen(key, true);
  const button = `<button class="toggle" data-fold="${esc(key)}" aria-expanded="${open}">${esc(title)}</button>`;
  return [{ attrs: 'class="type"', ...line(button) },
    ...rows.map((row) => ({ ...row, attrs: `class="${className}" data-group="${esc(key)}" ${open ? '' : 'hidden'}` }))];
}

const remember = (key, open) => localStorage.setItem(`pli:${key}`, open ? '1' : '0');

export function bindFolds(root) {
  // Boutons qui replient des lignes de tableau : <details> ne peut pas entourer des lignes.
  for (const button of root.querySelectorAll('button[data-fold]')) {
    button.onclick = () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', open);
      for (const row of root.querySelectorAll('tr[data-group]')) if (row.dataset.group === button.dataset.fold) row.hidden = !open;
      remember(button.dataset.fold, open);
    };
  }
  for (const d of root.querySelectorAll('details[data-fold]')) {
    d.ontoggle = () => remember(d.dataset.fold, d.open);
  }
}

/**
 * Carte d'une liste filtrée. filters : {text, …}, gardé d'une page à l'autre ; selects : [[nom du filtre, texte sans choix, choix]] ;
 * zone : l'identifiant du tableau, seul redessiné pour ne pas perdre la saisie en cours ; table : renvoie son HTML ; notes : sous le tableau.
 */
export function filteredCard({ prefix, filters, selects, zone, table, notes }) {
  const html = `<section class="card"><div class="filters">
    <input type="text" id="${prefix}-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
    ${selects.map(([name, all, list]) => `<select id="${prefix}-${name}" aria-label="${all}">${options([['', all], ...list], filters[name])}</select>`).join('')}</div>
    <div id="${zone}">${table()}</div>${notes.map((note) => `<p class="muted">${note}</p>`).join('')}</section>`;
  return block(html, (root) => {
    for (const name of Object.keys(filters)) {
      const control = root.querySelector(`#${prefix}-${name}`);
      control.oninput = () => {
        filters[name] = control.value;
        const place = root.querySelector(`#${zone}`);
        place.innerHTML = table();
        bindFolds(place); // les groupes restent repliables après un filtrage
      };
    }
  });
}
