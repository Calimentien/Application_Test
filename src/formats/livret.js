// Export d'un compte d'épargne BoursoBank : une ligne par opération, avec deux colonnes « Solde »
// (le montant de l'opération, puis le solde du compte).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, incomplete } from './compte.js';

const ORGANISME = 'BoursoBank';
const COLUMNS = ['date operation', 'date valeur', 'libelle', 'solde', 'numero compte', 'libelle compte'];

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
export const isLivret = (rows) => COLUMNS.every((c) => headersOf(rows).includes(c))
  && headersOf(rows).filter((h) => h === 'solde').length === 2;

const linesOf = (rows) => rows.slice(1).filter((r) => r.some((c) => String(c ?? '').trim()));

/** Le nom du compte écrit dans le fichier. Le numéro de compte n'est pas conservé. */
export function livretName(rows) {
  const col = headersOf(rows).indexOf('libelle compte');
  const names = [...new Set(linesOf(rows).map((r) => String(r[col] ?? '').trim()))];
  if (names.length > 1) throw new Error('plusieurs comptes dans ce fichier : exportez un compte à la fois.');
  return names[0] || ORGANISME;
}

const INTEREST = /inter\.|\binterets?\b/;
const codeOf = (label, amount) => (INTEREST.test(normalize(label)) ? 'T' : amount < 0 ? 'R' : 'V');

/** Une ligne du fichier, montants en centimes : { booked, date, amount, balance, code }. */
function lineReader(rows) {
  const headers = headersOf(rows);
  const [booked, valued, label] = COLUMNS.map((c) => headers.indexOf(c));
  const [amount, balance] = [headers.indexOf('solde'), headers.lastIndexOf('solde')];
  return (r) => {
    const dates = [r[booked], r[valued]].map(parseDate);
    const amounts = [r[amount], r[balance]].map(parseNumber);
    if ([...dates, ...amounts].includes(null)) throw new Error('une ligne n’a pas de date ou de montant lisible.');
    const [moved, left] = amounts.map((n) => Math.round(n * 100));
    return { booked: dates[0], date: dates[1], amount: moved, balance: left, code: codeOf(r[label], moved) };
  };
}

/** Les opérations (V : versement, R : retrait, T : intérêts) et le solde qui les précédait, en centimes. */
function parse(rows) {
  const lines = linesOf(rows).map(lineReader(rows)).sort((a, b) => a.booked.localeCompare(b.booked));
  if (!lines.length) return { opening: 0, operations: [] };
  // Le solde d'une ligne compte les opérations enregistrées jusqu'à sa date de valeur.
  const anchor = lines.find((l) => l.booked === l.date) ?? lines[0];
  const counted = lines.filter((l) => l.booked <= anchor.date).reduce((s, l) => s + l.amount, 0);
  return { opening: anchor.balance - counted, operations: lines.map((l) => [l.date, l.code, '', l.amount]) };
}

/** `known` : les opérations des imports précédents (details.operations). */
export function readLivret(rows, known = []) {
  const { opening, operations } = parse(rows);
  if (!operations.length) return { values: [], flows: [], skipped: 0 };
  if (opening !== 0 && !known.length) throw incomplete();
  const days = combine(known, operations);

  const compte = account(ORGANISME, 100, livretName(rows));
  const book = {
    T: (date, cents) => compte.month(date, { interest: cents }),
    V: (date, cents) => compte.flow(date, 'versement', cents),
    R: (date, cents) => compte.flow(date, 'retrait', cents),
  };
  const ends = [days[0][0], days.at(-1)[0]];
  let cash = 0;
  for (const [date, ops] of days) {
    for (const [, code, , cents] of ops) { cash += cents; book[code](date, cents); }
    // Les intérêts s'acquièrent toute l'année mais sont versés le 31/12 : un relevé à chaque opération les
    // concentrerait sur la fin de l'année. On ne relève que l'ouverture, les intérêts et la dernière date.
    if (ends.includes(date) || ops.some(([, code]) => code === 'T')) compte.value(date, cash);
  }
  // rewrites : chaque import recalcule tous les relevés, merge() retire donc les précédents.
  return compte.result({ keys: ['interest'], rewrites: 1, operations: days.flatMap(([, ops]) => ops) });
}
