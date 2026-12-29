// Relevé de Bondora (Go & Grow) : un classeur, une ligne par opération avec le solde qui suit.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

const ORGANISME = 'Bondora';
const COLUMNS = { date: 'jour du paiement', type: 'type de paiement', in: 'rentrant', out: 'sortant', balance: 'solde' };
const TRANSFER = 'paiement sepa'; // versement ou retrait, selon la colonne remplie
const YIELD = 'rendements de go & grow';
const UNIT = 100;

/** Les titres des colonnes suivent un résumé : { rows, col } à partir de leur ligne, ou null. */
function statement(sheets) {
  for (const { data } of sheets) {
    for (let head = 0; head < Math.min(data.length, 20); head++) {
      const headers = data[head].map(normalize);
      const col = Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(label)]));
      if (Object.values(col).every((i) => i >= 0)) return { rows: data.slice(head + 1), col };
    }
  }
  return null;
}
export const isBondora = (sheets) => Boolean(statement(sheets));

const cents = (cell) => Math.round((parseNumber(cell) ?? 0) * UNIT);

/**
 * Le solde dit ce que fait chaque ligne : un déplacement entre objectifs ne le change pas et ne compte pas.
 * Les codes sont ceux de « replay » (compte.js).
 */
function operationsOf({ rows, col }) {
  let previous; // solde après la ligne précédente
  return rows.filter((r) => normalize(r[col.type])).flatMap((r) => {
    const type = normalize(r[col.type]);
    const date = parseDate(r[col.date]);
    if (!date || parseNumber(r[col.balance]) === null) throw new Error('une ligne n’a pas de date ou de solde lisible.');
    const balance = cents(r[col.balance]);
    const change = previous === undefined ? undefined : balance - previous;
    previous = balance;
    if (type !== TRANSFER && type !== YIELD) {
      if (change) throw new Error(`type d’opération Bondora inconnu : « ${r[col.type]} ».`);
      return [];
    }
    const amount = cents(r[col.in]) - Math.abs(cents(r[col.out]));
    if (change !== undefined && change !== amount) throw new Error(`relevé Bondora incohérent au ${date} : le solde ne suit pas les opérations.`);
    if (type === YIELD) return [[date, 'T', '', amount]];
    return [[date, amount < 0 ? 'R' : 'V', '', amount]];
  });
}

/** `known` : les opérations des imports précédents, pour pouvoir importer par périodes. */
export function readBondora(sheets, known = []) {
  const added = operationsOf(statement(sheets));
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);

  const compte = account(ORGANISME, UNIT);
  const { cash } = replay(compte, days, UNIT);
  return compte.result({ cash, keys: ['interest'], operations: days.flatMap(([, operations]) => operations) });
}
