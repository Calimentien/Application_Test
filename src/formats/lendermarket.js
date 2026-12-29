// Relevé de compte Lendermarket (Excel ou CSV), une ligne par opération : des dizaines de milliers de lignes.
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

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
const UNIT = 100;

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
  return { date, code, investment: String(row[col.investment] ?? ''), amount: Math.round(amount * UNIT) };
}

/** Prêts en cours et remboursés ; rien si le fichier ne contient pas l'achat de chaque prêt remboursé. */
function loanCounts(lines) {
  const left = new Map();
  for (const { code, investment, amount } of lines) if (code === 'I') left.set(investment, (left.get(investment) ?? 0) - amount);
  for (const { code, investment, amount } of lines) {
    if (code !== 'C') continue;
    if (!left.has(investment)) return {};
    left.set(investment, left.get(investment) - amount);
  }
  const openLoans = [...left.values()].filter((v) => v > 0).length;
  return { openLoans, closedLoans: left.size - openLoans };
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readLendermarket(rows, known = []) {
  const col = columnsOf(rows);
  const lines = rows.slice(1).filter((r) => normalize(r[col.type])).map((r) => lineOf(r, col));
  if (!lines.length) return { values: [], flows: [], skipped: 0 };
  // On n'enregistre qu'un total par jour et par type : le détail pèserait des centaines de kilo-octets.
  const totals = [...groupBy(lines, (l) => `${l.date}|${l.code}`).values()]
    .map((list) => [list[0].date, list[0].code, '', list.reduce((s, l) => s + l.amount, 0)]);
  const days = combine(known, totals);

  const compte = account(ORGANISME, UNIT);
  const { cash, lent, bonus } = replay(compte, days, UNIT);
  return compte.result({ lent, cash, bonus, ...loanCounts(lines), operations: days.flatMap(([, operations]) => operations) });
}
