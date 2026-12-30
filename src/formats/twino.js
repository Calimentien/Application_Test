// Relevé de compte Twino : un classeur dont une feuille liste les mouvements des deux portefeuilles.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromLines } from './compte.js';

const ORGANISME = 'Twino';
const COLUMNS = { date: 'Processing Date', type: 'Type', detail: 'Description', loan: 'Loan Number', isin: 'ISIN', amount: 'Amount, EUR', wallet: 'Wallet' };
const UNIT = 1e8;

/** La feuille des mouvements, sous une ligne de titre : { rows, col }, ou null. */
function statement(sheets) {
  for (const { data } of sheets) {
    for (let head = 0; head < Math.min(data.length, 10); head++) {
      const headers = data[head].map(normalize);
      const col = Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(normalize(label))]));
      if (Object.values(col).every((i) => i >= 0)) return { rows: data.slice(head + 1), col };
    }
  }
  return null;
}
export const isTwino = (sheets) => Boolean(statement(sheets));

/**
 * Le libellé dit ce qu'est le montant, quel que soit le type de remboursement ; les codes sont ceux de
 * « replay » (compte.js). Un transfert entre portefeuilles ne compte pas.
 */
function codeOf(type, detail, amount) {
  if (type === 'wallet_transfer') return '';
  if (type === 'funding') return 'V';
  if (type === 'withdrawal') return 'R';
  if (detail === 'principal') return amount < 0 ? 'I' : 'C';
  return { interest: 'T', withholding_tax: 'X' }[detail] ?? null;
}

function lineOf(row, col) {
  const date = parseDate(row[col.date]);
  const amount = parseNumber(row[col.amount]);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  const code = codeOf(normalize(row[col.type]), normalize(row[col.detail]), amount);
  if (code === null) throw new Error(`type d’opération Twino inconnu : « ${row[col.type]} ${row[col.detail] ?? ''} ».`);
  return { date, code, investment: String(row[col.loan] ?? ''), amount: Math.round(amount * UNIT) };
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readTwino(sheets, known = []) {
  const { rows, col } = statement(sheets);
  const lines = rows.filter((r) => normalize(r[col.type])).map((r) => lineOf(r, col)).filter((l) => l.code);
  return fromLines(ORGANISME, lines, known, { unit: UNIT, keys: ['capital', 'interest', 'tax'] });
}
