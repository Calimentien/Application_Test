// Tableaux qu'on trie en cliquant sur le titre d'une colonne.
import { block, cardTable } from './ui.js';

/** Les valeurs inconnues restent en bas, dans les deux sens. */
function compare(a, b, direction) {
  if (a === null || b === null) return (a === null) - (b === null);
  return direction * (typeof a === 'string' ? a.localeCompare(b, 'fr') : a - b);
}

function heading(title, column, sort) {
  const active = column === sort.column;
  const order = active ? (sort.direction > 0 ? 'ascending' : 'descending') : 'none';
  return `<th aria-sort="${order}"><button class="sort" data-column="${column}">${title}<span aria-hidden="true">${active ? (sort.direction > 0 ? ' ▲' : ' ▼') : ''}</span></button></th>`;
}

/**
 * rows : chacune avec « keys », une valeur de tri par colonne, la première étant le nom ; render(titres, lignes) donne le tableau.
 * sort : {column, direction}, modifié au clic. Un premier clic range les textes de A à Z, les nombres du plus grand au plus petit.
 */
function sortable(zone, columns, rows, sort, render) {
  const draw = () => {
    const ordered = [...rows].sort((a, b) => compare(a.keys[sort.column], b.keys[sort.column], sort.direction) || compare(a.keys[0], b.keys[0], 1));
    zone.innerHTML = render(columns.map((title, i) => heading(title, i, sort)).join(''), ordered);
    for (const button of zone.querySelectorAll('[data-column]')) {
      button.onclick = () => {
        const column = +button.dataset.column;
        const isText = rows.some((row) => typeof row.keys[column] === 'string');
        sort.direction = column === sort.column ? -sort.direction : (isText ? 1 : -1);
        sort.column = column;
        draw();
        zone.querySelector(`[data-column="${column}"]`).focus();
      };
    }
  };
  draw();
}

/** Tableau simple. rows : [{keys, cells: [[html, classe]]}]. */
export const sortableTable = (zone, columns, rows, sort) => sortable(zone, columns, rows, sort,
  (heads, ordered) => `<table class="sorted"><thead><tr>${heads}</tr></thead><tbody>${ordered
    .map(({ cells }) => `<tr>${cells.map(([html, tone = '']) => `<td class="${tone}">${html}</td>`).join('')}</tr>`).join('')}</tbody></table>`);

/** Le tableau en cartes de ui.js, triable. rows : ses lignes, avec « keys » ; total : la ligne qui reste en bas. */
export const sortableCards = (columns, rows, sort, { total, ...options }) => block('<div class="sort-zone"></div>',
  (root) => sortable(root.querySelector('.sort-zone'), columns, rows, sort,
    (heads, ordered) => cardTable(columns, [...ordered, total], { ...options, heads, className: 'sorted' })));
