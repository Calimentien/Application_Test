// Export des opérations Trade Republic (CSV ou Excel) : le compte espèces, ses virements et ses intérêts avec l'impôt retenu.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromSavings } from './compte.js';

const ORGANISME = 'Trade Republic';
const COLUMNS = ['datetime', 'category', 'type', 'amount', 'fee', 'tax', 'currency'];
const UNIT = 100;

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(COLUMNS.map((title) => [title, headers.indexOf(title)]));
};
export const isTradeRepublic = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

const cents = (cell) => Math.round((parseNumber(cell) ?? 0) * UNIT);

/** Le code de « replay » (compte.js) du montant de la ligne, ou null. Les titres achetés ne sont pas suivis. */
function codeOf(category, type) {
  if (category !== 'CASH') return null;
  if (type === 'INTEREST_PAYMENT') return 'T';
  if (type.endsWith('_INBOUND')) return 'V';
  return type.includes('OUTBOUND') ? 'R' : null;
}

/** L'impôt et les frais sont à part du montant, qui est donc brut. */
function linesOf(row, col) {
  const code = codeOf(row[col.category], String(row[col.type]));
  if (!code) throw new Error(`opération Trade Republic non prise en charge : « ${row[col.category]} ${row[col.type]} » (seul le compte espèces est suivi).`);
  const date = parseDate(row[col.datetime]);
  if (!date || parseNumber(row[col.amount]) === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  if (row[col.currency] !== 'EUR') throw new Error('seuls les relevés Trade Republic en euros sont pris en charge.');
  const extra = [['X', cents(row[col.tax])], ['F', -Math.abs(cents(row[col.fee]))]];
  return [[code, cents(row[col.amount])], ...extra.filter(([, amount]) => amount)].map(([c, amount]) => [date, c, '', amount]);
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readTradeRepublic(rows, known = []) {
  const col = columnsOf(rows);
  const lines = rows.slice(1).filter((r) => r[col.type]).flatMap((r) => linesOf(r, col));
  return fromSavings(ORGANISME, lines, known, UNIT, ['interest', 'tax']);
}
