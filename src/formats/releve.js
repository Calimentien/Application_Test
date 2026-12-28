// Relevés de compte Swaper, PeerBerry et Hive5 (une ligne par opération) : la valeur du compte est reconstituée.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, incomplete } from './compte.js';

// V : dépôt, R : retrait, I : investissement, C : capital récupéré, T : intérêts,
// P : remboursement dont le relevé ne dit pas la part de capital.
// Swaper et PeerBerry nomment leurs opérations de la même façon, à quelques exceptions près.
const COMMON = {
  withdrawal: 'R', investment: 'I',
  repayment_principal: 'C', buyback_principal: 'C', repayment_interest: 'T', buyback_interest: 'T',
};
const SWAPER = {
  organisme: 'Swaper',
  columns: ['booking date', 'transaction type', 'amount', 'loan number'],
  codes: { ...COMMON, funding: 'V', investment_sell: 'C', extension_interest: 'T' },
};
const PEERBERRY = {
  organisme: 'PeerBerry',
  columns: ['date', 'type', 'amount', 'loan id'],
  codes: { ...COMMON, deposit: 'V' },
};

const HIVE5 = {
  organisme: 'Hive5',
  columns: ['date', 'payment type', 'amount', 'investment id'],
  codes: { deposit: 'V', withdrawal: 'R', investment: 'I', repayment: 'P' },
  unsigned: true, // tous les montants sont positifs : le sens vient du type
};
// Au-delà de cette part de la mise restante, un remboursement ne peut pas n'être que des intérêts.
const MAX_INTEREST = 0.2;

// Les montants ont jusqu'à huit décimales : on les additionne en entiers.
const UNIT = 1e8;

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
const has = (rows, columns) => columns.every((c) => headersOf(rows).includes(c));
export const isSwaper = (rows) => has(rows, [...SWAPER.columns, 'loan originator']);
export const isPeerBerry = (rows) => has(rows, [...PEERBERRY.columns, 'currency', 'loan status']);
export const isHive5 = (rows) => has(rows, [...HIVE5.columns, 'id', 'currency']);
/** L'autre export Swaper, la liste des prêts en cours : sans dépôts ni prêts remboursés. */
export const isSwaperLoanList = (rows) => has(rows, ['loan number', 'loan progress status', 'own amount']);

/** Certains exports Swaper répètent toutes leurs lignes une seconde fois. */
function withoutRepeat(lines) {
  const half = lines.length / 2;
  const same = Number.isInteger(half) && half > 1 && lines.slice(0, half).every((r, i) => String(r) === String(lines[half + i]));
  return same ? lines.slice(0, half) : lines;
}

function operationsOf({ organisme, columns, codes, unsigned }, rows) {
  const col = columns.map((c) => headersOf(rows).indexOf(c));
  const currency = headersOf(rows).indexOf('currency');
  const lines = withoutRepeat(rows.slice(1).filter((r) => normalize(r[col[1]])));
  return lines.map((r) => {
    const code = codes[normalize(r[col[1]])];
    if (!code) throw new Error(`type d’opération ${organisme} inconnu : « ${r[col[1]]} ».`);
    if (currency >= 0 && normalize(r[currency]) !== 'eur') throw new Error(`devise non prise en charge : « ${r[currency]} » (euros seulement).`);
    const date = parseDate(r[col[0]]);
    const amount = parseNumber(r[col[2]]);
    if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
    const sign = unsigned && (code === 'R' || code === 'I') ? -1 : 1;
    return [date, code, String(r[col[3]] ?? '').trim(), Math.round((unsigned ? Math.abs(amount) : amount) * UNIT) * sign];
  });
}

/** Part de capital d'un remboursement global, connaissant la mise qui reste due sur ce prêt. */
function capitalOf(amount, due) {
  if (amount >= due) return due; // le prêt est soldé, le surplus sont les intérêts
  return amount > due * MAX_INTEREST ? amount : 0;
}

/** Rejoue les opérations dans l'ordre et tient les soldes : liquidités, capital prêté, reste dû par prêt. */
function ledger(compte) {
  const open = new Map(); // capital restant par prêt
  let cash = 0;
  let lent = 0;
  const lend = (loan, amount) => {
    open.set(loan, (open.get(loan) ?? 0) + amount);
    lent += amount;
  };
  const actions = {
    V: (date, loan, amount) => compte.flow(date, 'versement', amount),
    R: (date, loan, amount) => compte.flow(date, 'retrait', amount),
    T: (date, loan, amount) => compte.month(date, { interest: amount }),
    I(date, loan, amount) { lend(loan, -amount); compte.month(date, { capital: 0 }); },
    C(date, loan, amount) { lend(loan, -amount); compte.month(date, { capital: amount }); },
    P(date, loan, amount) {
      // « --- » : un gain qui ne vient d'aucun prêt. Un prêt inconnu signale un historique tronqué.
      if (!open.has(loan) && /\d/.test(loan)) throw incomplete();
      const capital = capitalOf(amount, Math.max(open.get(loan) ?? 0, 0));
      if (capital) lend(loan, -capital);
      compte.month(date, { capital, interest: amount - capital });
    },
  };
  return {
    add([date, code, loan, amount]) { cash += amount; actions[code](date, loan, amount); },
    closeDay(date) {
      // Des soldes négatifs trahissent un historique troué. Marge d'un euro pour les arrondis.
      if (cash < -UNIT || lent < -UNIT) throw incomplete();
      compte.value(date, cash + lent);
    },
    summary() {
      const loans = [...open.values()].map((v) => Math.round(v / (UNIT / 100)));
      return { lent, cash, openLoans: loans.filter((v) => v > 0).length, closedLoans: loans.filter((v) => v <= 0).length };
    },
  };
}

/** `known` : les opérations des imports précédents (details.operations). */
function read(format, rows, known = []) {
  const added = operationsOf(format, rows);
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);
  if (!days[0][1].some(([, code]) => code === 'V')) throw incomplete();

  const compte = account(format.organisme, UNIT);
  const book = ledger(compte);
  for (const [date, operations] of days) {
    // Les placements d'abord : le relevé ne donne pas l'ordre des opérations d'une même journée.
    for (const operation of [...operations].sort((a, b) => (b[1] === 'I') - (a[1] === 'I'))) book.add(operation);
    book.closeDay(date);
  }
  return compte.result({ ...book.summary(), operations: days.flatMap(([, operations]) => operations) });
}

export const readSwaper = (rows, known) => read(SWAPER, rows, known);
export const readPeerBerry = (rows, known) => read(PEERBERRY, rows, known);
export const readHive5 = (rows, known) => read(HIVE5, rows, known);
