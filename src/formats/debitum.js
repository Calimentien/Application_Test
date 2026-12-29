// Export de Debitum : un classeur dont la feuille « Detailed Balance » a une ligne par opération.
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

const ORGANISME = 'Debitum';
const COLUMNS = {
  date: 'date', asset: 'asset id', type: 'transaction type', total: 'total turnover',
  capital: 'principal repaid', interest: 'interest repaid', penalty: 'penalty repaid', boost: 'interest boost repaid',
};
// Les codes sont ceux de « replay » (compte.js) : chaque type donne [code, colonne du montant].
const TYPES = {
  deposit: [['V', 'total']], withdrawal: [['R', 'total']], investment: [['I', 'total']], tax: [['X', 'total']],
  affiliate: [['B', 'total']], cashback: [['B', 'total']],
  repayment: [['C', 'capital'], ['T', 'interest'], ['T', 'penalty'], ['B', 'boost']],
  subscription: [], // une réservation : l'argent part avec la ligne « INVESTMENT » qui la suit
};
// Les montants ont dix décimales et plus : on les additionne en entiers.
const UNIT = 1e8;

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
const statement = (sheets) => sheets.find((s) => Object.values(COLUMNS).every((c) => headersOf(s.data).includes(c)))?.data;
export const isDebitum = (sheets) => Boolean(statement(sheets));

const units = (cell) => Math.round((parseNumber(cell) ?? 0) * UNIT);

/** Les opérations d'une ligne. Seul le capital a besoin de son prêt, pour compter les prêts en cours. */
function lineOperations(row, col) {
  const parts = TYPES[normalize(row[col.type])];
  if (!parts) throw new Error(`type d’opération Debitum inconnu : « ${row[col.type]} ».`);
  if (!parts.length) return [];
  const date = parseDate(row[col.date]);
  if (!date || parseNumber(row[col.total]) === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  const operations = parts.map(([code, column]) => [date, code, code === 'I' || code === 'C' ? String(row[col.asset] ?? '') : '', units(row[col[column]])]);
  // Un remboursement doit être entièrement expliqué par ses colonnes, au centime près.
  if (parts.length > 1 && Math.abs(operations.reduce((s, o) => s + o[3], 0) - units(row[col.total])) > UNIT / 100) {
    throw new Error(`remboursement Debitum du ${date} : son total ne correspond pas à son détail.`);
  }
  return operations.filter((o) => o[3]);
}

/** Une opération par jour, par code et par prêt : un relevé compte des milliers de petites lignes. */
function operationsOf(rows) {
  const headers = headersOf(rows);
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(label)]));
  // La dernière ligne, un total, n'a pas de type.
  const all = rows.slice(1).filter((r) => normalize(r[col.type])).flatMap((r) => lineOperations(r, col));
  return [...groupBy(all, ([date, code, loan]) => `${date}|${code}|${loan}`).values()]
    .map((list) => [...list[0].slice(0, 3), list.reduce((s, o) => s + o[3], 0)]);
}

/** `known` : les opérations des imports précédents, pour pouvoir importer par périodes. */
export function readDebitum(sheets, known = []) {
  const added = operationsOf(statement(sheets));
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);

  const compte = account(ORGANISME, UNIT);
  const { cash, lent, bonus, loans } = replay(compte, days, UNIT);
  const left = [...loans.values()];
  return compte.result({
    lent, cash, bonus, openLoans: left.filter((v) => v > 0).length, closedLoans: left.filter((v) => v <= 0).length,
    keys: ['capital', 'interest', 'tax'], operations: days.flatMap(([, operations]) => operations),
  });
}
