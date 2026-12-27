// Relevé de compte Swaper (« Booking date, Transaction type, Amount… ») : la valeur du compte est reconstituée.
import { normalize } from './import.js';
import { parseDate, parseNumber } from './parse.js';

export const ORGANISME = 'Swaper';
const ID = `${ORGANISME}|${ORGANISME}`;

const COLUMNS = ['booking date', 'transaction type', 'amount', 'loan number', 'loan originator'];
// V : dépôt, R : retrait, I : investissement, C : capital récupéré, T : intérêts.
const CODES = {
  funding: 'V', withdrawal: 'R', investment: 'I',
  repayment_principal: 'C', buyback_principal: 'C', investment_sell: 'C',
  repayment_interest: 'T', extension_interest: 'T', buyback_interest: 'T',
};
// Les montants Swaper ont jusqu'à huit décimales : on les additionne en entiers.
const UNIT = 1e8;
const euros = (units) => Math.round(units / (UNIT / 100)) / 100 || 0; // jamais « -0 »

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
export const isSwaper = (rows) => COLUMNS.every((c) => headersOf(rows).includes(c));
/** L'autre export Swaper, la liste des prêts en cours : sans dépôts ni prêts remboursés. */
export const isSwaperLoanList = (rows) => ['loan number', 'loan progress status', 'own amount'].every((c) => headersOf(rows).includes(c));

/** Certains exports Swaper répètent toutes leurs lignes une seconde fois. */
function withoutRepeat(lines) {
  const half = lines.length / 2;
  const same = Number.isInteger(half) && half > 1 && lines.slice(0, half).every((r, i) => String(r) === String(lines[half + i]));
  return same ? lines.slice(0, half) : lines;
}

function operationsOf(rows) {
  const col = COLUMNS.map((c) => headersOf(rows).indexOf(c));
  const lines = withoutRepeat(rows.slice(1).filter((r) => normalize(r[col[1]])));
  return lines.map((r) => {
    const code = CODES[normalize(r[col[1]])];
    if (!code) throw new Error(`type d’opération Swaper inconnu : « ${r[col[1]]} ».`);
    const date = parseDate(r[col[0]]);
    const amount = parseNumber(r[col[2]]);
    if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
    return [date, code, String(r[col[3]] ?? '').trim(), Math.round(amount * UNIT)];
  });
}

const byDay = (operations) => operations.reduce((days, op) => days.set(op[0], [...(days.get(op[0]) ?? []), op]), new Map());

/**
 * Réunit les opérations déjà importées et celles du fichier, ce qui permet d'importer par périodes.
 * Pour une date présente des deux côtés, on garde la version la plus fournie.
 */
function combine(known, added) {
  const days = byDay(known);
  const fresh = byDay(added);
  const range = (map) => [...map.keys()].sort();
  const [before, after] = [range(days), range(fresh)];
  if (before.length && (after[0] > before.at(-1) || after.at(-1) < before[0])) {
    throw new Error(`il manque une période : l’export doit reprendre une date déjà importée (du ${before[0]} au ${before.at(-1)}).`);
  }
  for (const [date, ops] of fresh) if (ops.length >= (days.get(date)?.length ?? 0)) days.set(date, ops);
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

const incomplete = () => new Error('export incomplet : commencez par les opérations depuis l’ouverture du compte.');

/** `known` : les opérations des imports précédents (details.operations). */
export function readSwaper(rows, known = []) {
  const added = operationsOf(rows);
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);
  if (!days[0][1].some(([, code]) => code === 'V')) throw incomplete();

  const base = { id: ID, organisme: ORGANISME, name: ORGANISME };
  const open = new Map(); // capital restant par prêt
  const months = new Map();
  const values = [];
  const flows = [];
  let cash = 0;
  let lent = 0;
  for (const [date, operations] of days) {
    for (const [, code, loan, amount] of operations) {
      cash += amount;
      if (code === 'V' || code === 'R') {
        flows.push({ ...base, date, kind: code === 'V' ? 'versement' : 'retrait', amount: euros(Math.abs(amount)) });
        continue;
      }
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month, capital: 0, interest: 0 };
      months.set(month, m);
      if (code === 'T') { m.interest += amount; continue; }
      // Investissement : montant négatif, le capital prêté augmente. Capital récupéré : l'inverse.
      open.set(loan, (open.get(loan) ?? 0) - amount);
      lent -= amount;
      if (code === 'C') m.capital += amount;
    }
    // Des soldes négatifs trahissent un historique troué. Marge d'un euro pour les arrondis.
    if (cash < -UNIT || lent < -UNIT) throw incomplete();
    values.push({ ...base, date, value: euros(cash + lent) });
  }

  const list = [...months.values()];
  const total = (key) => euros(list.reduce((s, m) => s + m[key], 0));
  const loans = [...open.values()].map(euros);
  const details = {
    date: values.at(-1).date,
    lent: euros(lent),
    openLoans: loans.filter((v) => v > 0).length,
    closedLoans: loans.filter((v) => v <= 0).length,
    cash: euros(cash),
    capital: total('capital'), interest: total('interest'), bonus: 0,
    months: list.map((m) => ({ month: m.month, capital: euros(m.capital), interest: euros(m.interest) })),
    operations: days.flatMap(([, operations]) => operations),
  };
  return { values, flows, skipped: 0, details: { [ID]: details } };
}
