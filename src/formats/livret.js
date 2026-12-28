// Export d'un compte d'épargne BoursoBank : une ligne par opération, avec deux colonnes « Solde »
// (le montant de l'opération, puis le solde du compte).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, byDay, combine, incomplete } from './compte.js';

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

/** Les opérations (V : versement, R : retrait, T : intérêts) et le solde qui les précédait, en centimes. */
function parse(rows) {
  const headers = headersOf(rows);
  const [booked, valued, label] = COLUMNS.map((c) => headers.indexOf(c));
  const amount = headers.indexOf('solde');
  const balance = headers.lastIndexOf('solde');
  const lines = linesOf(rows).map((r) => {
    const line = {
      booked: parseDate(r[booked]), date: parseDate(r[valued]),
      amount: Math.round(parseNumber(r[amount]) * 100), balance: Math.round(parseNumber(r[balance]) * 100),
    };
    if (!line.booked || !line.date || parseNumber(r[amount]) === null || parseNumber(r[balance]) === null) {
      throw new Error('une ligne n’a pas de date ou de montant lisible.');
    }
    const interest = /inter\.|\binterets?\b/.test(normalize(r[label]));
    line.code = interest ? 'T' : line.amount < 0 ? 'R' : 'V';
    return line;
  }).sort((a, b) => a.booked.localeCompare(b.booked));
  // Le solde d'une ligne compte les opérations enregistrées jusqu'à sa date de valeur.
  const anchor = lines.find((l) => l.booked === l.date) ?? lines[0];
  const opening = anchor
    ? anchor.balance - lines.filter((l) => l.booked <= anchor.date).reduce((s, l) => s + l.amount, 0) : 0;
  return { opening, operations: lines.map((l) => [l.date, l.code, '', l.amount]) };
}

/** `known` : les opérations des imports précédents (details.operations). */
export function readLivret(rows, known = []) {
  const { opening, operations } = parse(rows);
  if (!operations.length) return { values: [], flows: [], skipped: 0 };
  if (opening !== 0 && !known.length) throw incomplete();
  const days = combine(known, operations);

  const compte = account(ORGANISME, 100, livretName(rows));
  let cash = 0;
  for (const [i, [date, ops]] of days.entries()) {
    for (const [, code, , cents] of ops) {
      cash += cents;
      if (code === 'T') compte.month(date, { interest: cents });
      else compte.flow(date, code === 'V' ? 'versement' : 'retrait', cents);
    }
    // Les intérêts s'acquièrent toute l'année mais sont versés le 31/12 : un relevé à chaque opération les
    // concentrerait sur la fin de l'année. On ne relève que l'ouverture, les intérêts et la dernière date.
    if (i === 0 || i === days.length - 1 || ops.some(([, code]) => code === 'T')) compte.value(date, cash);
  }
  // rewrites : chaque import recalcule tous les relevés, merge() retire donc les précédents.
  return compte.result({ keys: ['interest'], rewrites: 1, operations: days.flatMap(([, ops]) => ops) });
}
