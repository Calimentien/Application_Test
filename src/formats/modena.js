// Relevé des transactions Modena (« Vault ») : un revenu par jour, avec quatre décimales.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromSavings } from './compte.js';

const ORGANISME = 'Modena';
const HEADERS = ['transaction type', 'date', 'amount'];
// Les codes sont ceux de « replay » (compte.js).
const CODES = { deposit: 'V', withdrawal: 'R', 'vault daily revenue': 'T', 'signup bonus': 'B' };
const UNIT = 10000;

/** Ces trois titres sont courants : il faut aussi une opération propre à Modena. */
export const isModena = (rows) => HEADERS.every((title, i) => normalize(rows[0]?.[i]) === title)
  && rows.some((r) => ['vault daily revenue', 'signup bonus'].includes(normalize(r[0])));

function lineOf([type, day, value]) {
  const code = CODES[normalize(type)];
  if (!code) throw new Error(`type d’opération Modena inconnu : « ${type} ».`);
  const date = parseDate(day);
  const amount = parseNumber(value);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  return [date, code, '', Math.round(amount * UNIT)];
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export const readModena = (rows, known = []) => fromSavings(ORGANISME, rows.slice(1).filter((r) => normalize(r[0])).map(lineOf), known, UNIT);
