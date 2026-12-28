// Morceaux d'écran réutilisés par plusieurs pages (utilisés aussi par le serveur).

export const tile = ([text, value, tone = '', note = '']) => `<div class="card"><div class="muted">${text}</div><div class="tile-value ${tone}">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;
export const tileRow = (list) => `<div class="tiles">${list.map(tile).join('')}</div>`;

/**
 * Tableau qui devient une suite de cartes sur écran étroit : « data-label » sert alors d'en-tête.
 * rows : [{name, cells: [[html, classe]], attrs, lead}] ; columns : tous les titres, celui des noms compris.
 * lead : le titre d'une petite colonne placée avant les noms, remplie par le « lead » de chaque ligne.
 */
export function cardTable(columns, rows, { empty = '', className = '', lead } = {}) {
  const body = rows.map(({ name, cells, attrs = '', lead: mark = '' }) => `<tr ${attrs}>${lead ? `<td class="lead">${mark}</td>` : ''}<td>${name}</td>${cells
    .map(([html, tone = ''], i) => `<td data-label="${columns[i + 1]}" class="${tone}">${html}</td>`).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table class="cards ${lead ? 'with-lead ' : ''}${className}"><thead><tr>${lead ? `<th class="lead">${lead}</th>` : ''}${columns.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${body || `<tr><td colspan="${columns.length + (lead ? 1 : 0)}">${empty}</td></tr>`}</tbody></table></div>`;
}

/** Légende d'un graphique : les couleurs suivent l'ordre des noms (déjà échappés). */
export const legend = (names) => names
  .map((name, i) => `<label><span class="swatch" style="background:var(--s${i + 1})"></span>${name}</label>`).join('');
