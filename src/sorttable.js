// Tableau qu'on trie en cliquant sur le titre d'une colonne.

/** Les valeurs inconnues restent en bas, dans les deux sens. */
function compare(a, b, direction) {
  if (a === null || b === null) return (a === null) - (b === null);
  return direction * (typeof a === 'string' ? a.localeCompare(b, 'fr') : a - b);
}

/**
 * rows : [{keys: une valeur de tri par colonne, cells: [[html, classe]]}], la première colonne étant le nom.
 * sort : {column, direction}, modifié au clic. Un premier clic range les noms de A à Z, les nombres du plus grand au plus petit.
 */
export function sortableTable(zone, columns, rows, sort) {
  const draw = () => {
    const ordered = [...rows].sort((a, b) => compare(a.keys[sort.column], b.keys[sort.column], sort.direction) || compare(a.keys[0], b.keys[0], 1));
    const heads = columns.map((title, i) => {
      const active = i === sort.column;
      const order = active ? (sort.direction > 0 ? 'ascending' : 'descending') : 'none';
      return `<th aria-sort="${order}"><button class="sort" data-column="${i}">${title}<span aria-hidden="true">${active ? (sort.direction > 0 ? ' ▲' : ' ▼') : ''}</span></button></th>`;
    });
    zone.innerHTML = `<table class="sorted"><thead><tr>${heads.join('')}</tr></thead><tbody>${ordered
      .map(({ cells }) => `<tr>${cells.map(([html, tone = '']) => `<td class="${tone}">${html}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    for (const button of zone.querySelectorAll('[data-column]')) {
      button.onclick = () => {
        const column = +button.dataset.column;
        sort.direction = column === sort.column ? -sort.direction : (column === 0 ? 1 : -1);
        sort.column = column;
        draw();
        zone.querySelector(`[data-column="${column}"]`).focus();
      };
    }
  };
  draw();
}
