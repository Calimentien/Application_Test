// Relevé Trade Republic (CSV) : le compte espèces, ses virements et ses intérêts avec l'impôt retenu.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromSavings } from './compte.js';

const ORGANISME = 'Trade Republic';
// Les colonnes sont lues à leur place : après un passage par un tableur, seul le premier titre peut subsister.
const AT = { datetime: 0, category: 3, type: 4, amount: 10, fee: 11, tax: 12, currency: 13 };
const UNIT = 100;

export const isTradeRepublic = (rows) => normalize(rows[0]?.[AT.datetime]) === 'datetime'
  && rows.some((r) => r[AT.category] === 'CASH' && /_(IN|OUT)BOUND|INTEREST/.test(r[AT.type] ?? ''));

const cents = (cell) => Math.round((parseNumber(cell) ?? 0) * UNIT);

/** Le code de « replay » (compte.js) du montant de la ligne, ou null. Les titres achetés ne sont pas suivis. */
function codeOf(category, type) {
  if (category !== 'CASH') return null;
  if (type === 'INTEREST_PAYMENT') return 'T';
  if (type.endsWith('_INBOUND')) return 'V';
  return type.includes('OUTBOUND') ? 'R' : null;
}

/** L'impôt et les frais sont à part du montant, qui est donc brut. */
function linesOf(row) {
  const code = codeOf(row[AT.category], String(row[AT.type]));
  if (!code) throw new Error(`opération Trade Republic non prise en charge : « ${row[AT.category]} ${row[AT.type]} » (seul le compte espèces est suivi).`);
  const date = parseDate(row[AT.datetime]);
  if (!date || parseNumber(row[AT.amount]) === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  if (row[AT.currency] !== 'EUR') throw new Error('seuls les relevés Trade Republic en euros sont pris en charge.');
  const extra = [['X', cents(row[AT.tax])], ['F', -Math.abs(cents(row[AT.fee]))]];
  return [[code, cents(row[AT.amount])], ...extra.filter(([, amount]) => amount)].map(([c, amount]) => [date, c, '', amount]);
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readTradeRepublic(rows, known = []) {
  const lines = rows.slice(1).filter((r) => r[AT.type]).flatMap(linesOf);
  return fromSavings(ORGANISME, lines, known, UNIT, ['interest', 'tax']);
}
