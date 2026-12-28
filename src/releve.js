// Relevés de compte Swaper, PeerBerry et Hive5 (une ligne par opération) : la valeur du compte est reconstituée.
import { normalize } from './import.js';
import { parseDate, parseNumber } from './parse.js';

// V : dépôt, R : retrait, I : investissement, C : capital récupéré, T : intérêts,
// P : remboursement dont le relevé ne dit pas la part de capital.
// Les deux plateformes nomment leurs opérations de la même façon, à quelques exceptions près.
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
const euros = (units) => Math.round(units / (UNIT / 100)) / 100 || 0; // jamais « -0 »

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
const has = (rows, columns) => columns.every((c) => headersOf(rows).includes(c));
export const isSwaper = (rows) => has(rows, [...SWAPER.columns, 'loan originator']);
export const isPeerBerry = (rows) => has(rows, [...PEERBERRY.columns, 'currency', 'loan status']);
/** L'autre export Swaper, la liste des prêts en cours : sans dépôts ni prêts remboursés. */
export const isHive5 = (rows) => has(rows, [...HIVE5.columns, 'id', 'currency']);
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

/** Part de capital d'un remboursement global, connaissant la mise qui reste due sur ce prêt. */
function capitalOf(amount, due) {
  if (amount >= due) return due; // le prêt est soldé, le surplus sont les intérêts
  return amount > due * MAX_INTEREST ? amount : 0;
}

const incomplete = () => new Error('export incomplet : commencez par les opérations depuis l’ouverture du compte.');

/** `known` : les opérations des imports précédents (details.operations). */
function read(format, rows, known = []) {
  const { organisme } = format;
  const id = `${organisme}|${organisme}`;
  const added = operationsOf(format, rows);
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);
  if (!days[0][1].some(([, code]) => code === 'V')) throw incomplete();

  const base = { id, organisme, name: organisme };
  const open = new Map(); // capital restant par prêt
  const months = new Map();
  const values = [];
  const flows = [];
  let cash = 0;
  let lent = 0;
  for (const [date, operations] of days) {
    // Les placements d'abord : le relevé ne donne pas l'ordre des opérations d'une même journée.
    for (const [, code, loan, amount] of [...operations].sort((a, b) => (b[1] === 'I') - (a[1] === 'I'))) {
      cash += amount;
      if (code === 'V' || code === 'R') {
        flows.push({ ...base, date, kind: code === 'V' ? 'versement' : 'retrait', amount: euros(Math.abs(amount)) });
        continue;
      }
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month, capital: 0, interest: 0 };
      months.set(month, m);
      if (code === 'T') { m.interest += amount; continue; }
      if (code === 'P') {
        // « --- » : un gain qui ne vient d'aucun prêt. Un prêt inconnu signale un historique tronqué.
        if (!open.has(loan) && /\d/.test(loan)) throw incomplete();
        const capital = capitalOf(amount, Math.max(open.get(loan) ?? 0, 0));
        if (capital) open.set(loan, open.get(loan) - capital);
        lent -= capital;
        m.capital += capital;
        m.interest += amount - capital;
        continue;
      }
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
  return { values, flows, skipped: 0, details: { [id]: details } };
}

export const readSwaper = (rows, known) => read(SWAPER, rows, known);
export const readPeerBerry = (rows, known) => read(PEERBERRY, rows, known);
export const readHive5 = (rows, known) => read(HIVE5, rows, known);
