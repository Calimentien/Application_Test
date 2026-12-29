// Relevé des transactions Modena (« Vault ») : un revenu par jour, avec quatre décimales.
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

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
export function readModena(rows, known = []) {
  const lines = rows.slice(1).filter((r) => normalize(r[0])).map(lineOf);
  if (!lines.length) return { values: [], flows: [], skipped: 0 };
  const totals = [...groupBy(lines, ([date, code]) => `${date}|${code}`).values()]
    .map((list) => [list[0][0], list[0][1], '', list.reduce((s, l) => s + l[3], 0)]);
  const days = combine(known, totals);

  const compte = account(ORGANISME, UNIT);
  const { cash, bonus } = replay(compte, days, UNIT);
  return compte.result({ cash, bonus, keys: ['interest'], operations: days.flatMap(([, operations]) => operations) });
}
