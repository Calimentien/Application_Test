// Relevé Monefit (CSV ou Excel) : des gains quotidiens, avec huit décimales.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromSavings } from './compte.js';

const ORGANISME = 'Monefit';
const COLUMNS = { date: 'Date', type: 'Détails', amount: 'Montant', fee: 'Frais', balance: 'Patrimoine total', currency: 'Devise' };
// Les codes sont ceux de « replay » (compte.js).
const CODES = { 'fonds ajoutes': 'V', 'fonds retires': 'R', 'gains percus': 'T', bonus: 'B' };
const UNIT = 1e8;

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(normalize(label))]));
};
export const isMonefit = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

const units = (cell) => {
  const amount = parseNumber(cell);
  return amount === null ? null : Math.round(amount * UNIT);
};

/** Les frais sont à part du montant : ils diminuent le solde. */
function linesOf(row, col) {
  const code = CODES[normalize(row[col.type])];
  if (!code) throw new Error(`type d’opération Monefit inconnu : « ${row[col.type]} ».`);
  const date = parseDate(row[col.date]);
  const amount = units(row[col.amount]);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  if (normalize(row[col.currency]) !== 'eur') throw new Error('seuls les relevés Monefit en euros sont pris en charge.');
  const fee = Math.abs(units(row[col.fee]) ?? 0);
  return [[date, code, '', amount], ...(fee ? [[date, 'F', '', -fee]] : [])];
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readMonefit(rows, known = []) {
  const col = columnsOf(rows);
  return fromSavings(ORGANISME, rows.slice(1).filter((r) => normalize(r[col.type])).flatMap((r) => linesOf(r, col)), known, UNIT);
}
