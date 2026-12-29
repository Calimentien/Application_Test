// Relevé des transactions Loanch (Excel ou CSV), une ligne par opération.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromLines } from './compte.js';

const ORGANISME = 'Loanch';
const COLUMNS = { date: 'date', amount: 'amount', type: 'transaction_type', investment: 'investment_id', loan: 'loan_id' };
// Les codes sont ceux de « replay » (compte.js).
const CODES = { deposit: 'V', withdrawal: 'R', 'placed investment': 'I', 'paid principal': 'C', 'paid interest': 'T', bonus: 'B' };

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(normalize(label))]));
};
export const isLoanch = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

function lineOf(row, col) {
  const code = CODES[normalize(row[col.type])];
  if (!code) throw new Error(`type d’opération Loanch inconnu : « ${row[col.type]} ».`);
  // La date d'un CSV peut être le numéro de jour d'Excel écrit en texte.
  const date = parseDate(/^\d{5}$/.test(row[col.date]) ? Number(row[col.date]) : row[col.date]);
  const amount = parseNumber(row[col.amount]);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  return { date, code, investment: String(row[col.investment] ?? ''), amount: Math.round(amount * 100) };
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readLoanch(rows, known = []) {
  const col = columnsOf(rows);
  const lines = rows.slice(1).filter((r) => normalize(r[col.type])).map((r) => lineOf(r, col));
  return fromLines(ORGANISME, lines, known);
}
