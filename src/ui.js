// Morceaux d'écran réutilisés par plusieurs pages (utilisés aussi par le serveur).
import { esc } from './format.js';

export const tile = ([text, value, tone = '', note = '']) => `<div class="card"><div class="muted">${text}</div><div class="tile-value ${tone}">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;
export const tileRow = (list) => `<div class="tiles">${list.map(tile).join('')}</div>`;

/**
 * Tableau qui devient une suite de cartes sur écran étroit : « data-label » sert alors d'en-tête.
 * rows : [{name, cells: [[html, classe]], attrs, lead}] ; columns : tous les titres, celui des noms compris.
 * heads : les titres en HTML, s'ils sont plus que du texte (tri).
 * lead : le titre d'une petite colonne placée avant les noms, remplie par le « lead » de chaque ligne.
 */
export function cardTable(columns, rows, { empty = '', className = '', lead, heads = columns.map((c) => `<th>${c}</th>`).join('') } = {}) {
  const body = rows.map(({ name, cells, attrs = '', lead: mark = '' }) => `<tr ${attrs}>${lead ? `<td class="lead">${mark}</td>` : ''}<td>${name}</td>${cells
    .map(([html, tone = ''], i) => `<td data-label="${columns[i + 1]}" class="${tone}">${html}</td>`).join('')}</tr>`).join('');
  return `<div class="table-wrap"><table class="cards ${lead ? 'with-lead ' : ''}${className}"><thead><tr>${lead ? `<th class="lead">${lead}</th>` : ''}${heads}</tr></thead>
    <tbody>${body || `<tr><td colspan="${columns.length + (lead ? 1 : 0)}">${empty}</td></tr>`}</tbody></table></div>`;
}

/** Légende d'un graphique : les couleurs suivent l'ordre des noms (déjà échappés). */
export const legend = (names) => names
  .map((name, i) => `<label><span class="swatch" style="background:var(--s${i + 1})"></span>${name}</label>`).join('');

/** Carte d'un établissement sur l'accueil : son initiale, son nom, une précision, un montant et un complément. */
export const projectCard = (href, name, note, amount, more) => `<a class="card project" href="${href}">
  <span class="avatar">${esc(name.slice(0, 1).toUpperCase())}</span>
  <strong>${esc(name)}</strong><span class="muted">${note}</span><span class="tile-value">${amount}</span>${more}</a>`;

/**
 * Un morceau d'écran : son HTML, et ce qu'il reste à faire une fois affiché (tracer une courbe, brancher un bouton).
 * « stack » en assemble plusieurs ; un simple texte HTML est accepté.
 */
export const block = (html, draw = () => {}) => ({ html, draw });
export const stack = (...parts) => block(
  parts.map((p) => (typeof p === 'string' ? p : p.html)).join(''),
  (root) => { for (const p of parts) if (typeof p !== 'string') p.draw(root); },
);
/** Pour un placement ou un prêt renommé, son nom d'origine reste indiqué. */
export const fileName = ({ name, libelle }) => (libelle ? `<p class="muted">Nom dans les fichiers : ${esc(name)}</p>` : '');
/** Un tableau simple : des titres, puis des lignes de cellules en HTML. */
export const plainTable = (heads, rows) => `<div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

/** Les choix d'une liste déroulante. list : [[valeur, texte]]. */
export const options = (list, selected) => list
  .map(([value, text]) => `<option value="${esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${esc(text)}</option>`).join('');
/** Un type de placement ou un nom : la valeur est le texte. */
export const sameText = (names) => names.map((name) => [name, name]);
/** Les banques proposées à la saisie dans un champ « list="banks" ». */
export const bankList = (banks) => `<datalist id="banks">${banks.map((b) => `<option value="${esc(b)}"></option>`).join('')}</datalist>`;

export const emptyCard = (text) => `<div class="card empty"><p>${text}</p></div>`;
