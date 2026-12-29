// Relevé de compte Lendermarket (Excel ou CSV), une ligne par opération : des dizaines de milliers de lignes.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromLines } from './compte.js';

const ORGANISME = 'Lendermarket';
const COLUMNS = { date: 'record date', investment: 'investment id', originator: 'loan originator', type: 'payment type', amount: 'amount' };
// Les codes sont ceux de « replay » (compte.js).
const CODES = {
  deposit: 'V', withdrawal: 'R', investment: 'I', 'campaign rewards and bonuses': 'B',
  'loan repayment principal received': 'C', 'loan buyback principal received': 'C',
  'loan repayment interest received': 'T', 'loan repayment delayed interest received': 'T',
  'loan buyback interest received': 'T', 'loan buyback delayed interest received': 'T',
  'loan extension interest received': 'T',
};

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(label)]));
};
export const isLendermarket = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

function lineOf(row, col) {
  const code = CODES[normalize(row[col.type])];
  if (!code) throw new Error(`type d’opération Lendermarket inconnu : « ${row[col.type]} ».`);
  const date = parseDate(row[col.date]);
  const amount = parseNumber(row[col.amount]);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  return { date, code, investment: String(row[col.investment] ?? ''), amount: Math.round(amount * 100) };
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readLendermarket(rows, known = []) {
  const col = columnsOf(rows);
  const lines = rows.slice(1).filter((r) => normalize(r[col.type])).map((r) => lineOf(r, col));
  return fromLines(ORGANISME, lines, known);
}
