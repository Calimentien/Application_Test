// Résumé des transactions Maclear : des totaux sur une période, sans le détail ni la date de chaque opération.
import { days } from '../dates.js';
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { account } from './compte.js';

const ORGANISME = 'Maclear';
const UNIT = 100;
// Rubrique du résumé → total tenu : V dépôts, R retraits, T intérêts, C capital remboursé, B primes, L prêté.
const LINES = {
  'interest payments': ['T'], 'principal repayments': ['C', 'L'], investments: ['L'], reserved: ['L'], deposits: ['V'],
  'returned funds': ['L'], withdrawals: ['R'], cashback: ['B'], referrals: ['B'], 'secondary market buy': ['L'],
  'secondary market sell': ['L'], 'secondary market loss': ['L'], 'secondary market fee': [],
};
// Ce qui augmente le capital prêté est un débit (négatif) dans le fichier.
const LENDING = new Set(['investments', 'reserved', 'secondary market buy']);
const BALANCE = /^(opening|closing) balance \((.+)\)$/;

const titleOf = (row) => normalize(row?.[0]);
export const isMaclear = (rows) => titleOf(rows[0]) === 'summary transaction' && /^opening balance \(/.test(titleOf(rows[1]));

function amountOf(row) {
  const amount = parseNumber(row[1]);
  if (amount === null || normalize(row[2]) !== 'eur') throw new Error(`montant Maclear illisible ou pas en euros : « ${row[0]} ».`);
  return Math.round(amount * UNIT);
}

/** Les totaux du fichier : soldes et dates d'ouverture et de clôture, et une somme par code. */
function summaryOf(rows) {
  const file = { sums: { V: 0, R: 0, T: 0, C: 0, B: 0, L: 0 } };
  for (const row of rows.slice(1)) {
    const title = titleOf(row);
    if (!title) continue;
    const balance = title.match(BALANCE);
    if (balance) file[balance[1]] = { date: parseDate(balance[2]), amount: amountOf(row) };
    else addLine(file.sums, row);
  }
  if (!file.opening?.date || !file.closing?.date) throw new Error('le résumé Maclear doit donner un solde de début et un solde de fin datés.');
  return file;
}

function addLine(sums, row) {
  const title = titleOf(row);
  const codes = LINES[title];
  if (!codes) throw new Error(`rubrique Maclear inconnue : « ${row[0]} ».`);
  const amount = amountOf(row);
  // Retraits et capital repris sont comptés en positif, quel que soit leur signe dans le fichier.
  for (const code of codes) {
    if (code !== 'L') sums[code] += Math.abs(amount);
    else sums.L += LENDING.has(title) ? -amount : -Math.abs(amount);
  }
}

/** Les imports précédents : date de fin → { opened, S (solde), V, R, T, C, B, L }, cumulés depuis l'ouverture. */
function snapshotsOf(operations) {
  return new Map([...groupBy(operations, ([date]) => date)].map(([date, list]) => [date, {
    opened: list[0][2], ...Object.fromEntries(list.map(([, code, , amount]) => [code, amount])),
  }]));
}

/**
 * Ajoute le fichier aux cumuls. Il part soit de l'ouverture (solde de début nul), soit d'un import précédent,
 * reconnu à sa date et à son solde ; ses totaux s'ajoutent alors à ceux de cet import.
 */
function addSummary(snapshots, { opening, closing, sums }) {
  const base = [...snapshots].find(([date, s]) => s.S === opening.amount && date > s.opened && Math.abs(days(date, opening.date)) <= 1)?.[1];
  const opened = base?.opened ?? opening.date;
  const known = [...snapshots.values()][0]?.opened;
  if (!base && (opening.amount !== 0 || (known && opening.date > known))) {
    throw new Error('résumé Maclear : commencez par la période depuis l’ouverture du compte, puis reprenez à la date de fin du dernier import.');
  }
  const total = Object.fromEntries(Object.entries(sums).map(([code, amount]) => [code, amount + (base?.[code] ?? 0)]));
  snapshots.set(closing.date, { opened, S: closing.amount, ...total });
}

/** `known` : les cumuls des imports précédents. Chaque import date ce qui a changé depuis le précédent. */
export function readMaclear(rows, known = []) {
  const snapshots = snapshotsOf(known);
  addSummary(snapshots, summaryOf(rows));
  const ordered = [...snapshots].sort(([a], [b]) => a.localeCompare(b));

  const compte = account(ORGANISME, UNIT);
  let previous = { V: 0, R: 0, T: 0, C: 0 };
  let since = ordered[0][1].opened;
  for (const [date, s] of ordered) {
    const change = (code) => s[code] - previous[code];
    if (change('V') < 0 || change('R') < 0) throw new Error('résumés Maclear incohérents : les versements ou retraits cumulés diminuent.');
    if (change('V')) compte.flow(date, 'versement', change('V'));
    if (change('R')) compte.flow(date, 'retrait', change('R'));
    // Un résumé d'un mois au plus permet de placer ses intérêts dans un mois ; au-delà, on ne devine pas.
    if (days(since, date) <= 31) compte.month(date, { capital: change('C'), interest: change('T') });
    compte.value(date, s.S + s.L);
    [previous, since] = [s, date];
  }

  const last = previous;
  return compte.result({
    lent: last.L, cash: last.S, bonus: last.B,
    totals: { capital: last.C / UNIT, interest: last.T / UNIT },
    rewrites: 1, // un import plus ancien change la répartition : merge() remplace les relevés et mouvements
    operations: ordered.flatMap(([date, { opened, ...amounts }]) => Object.entries(amounts).map(([code, amount]) => [date, code, opened, amount])),
  });
}
