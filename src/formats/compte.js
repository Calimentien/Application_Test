// Ce que tous les moteurs produisent : un « compte » par organisme, avec sa valeur, ses versements et son détail.
import { groupBy } from '../lists.js';

/** unit : nombre d'unités entières par euro (100 pour des centimes), pour additionner sans erreur d'arrondi. */
export function account(organisme, unit = 100, name = organisme) {
  const id = `${organisme}|${name}`;
  const base = { id, organisme, name };
  const euros = (n) => Math.round(n / (unit / 100)) / 100 || 0; // jamais « -0 »
  const values = [];
  const flows = [];
  const months = new Map();

  return {
    /** Pour un compte sans détail propre : la valeur et les versements seulement. */
    plain: () => ({ values, flows, skipped: 0 }),
    value(date, amount) { values.push({ ...base, date, value: euros(amount) }); },
    flow(date, kind, amount) { flows.push({ ...base, date, kind, amount: euros(Math.abs(amount)) }); },
    /** Ajoute au mois de cette date : { capital, interest, tax }. */
    month(date, amounts) {
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month };
      for (const [key, amount] of Object.entries(amounts)) m[key] = (m[key] ?? 0) + amount;
      months.set(month, m);
    },
    /** Totaux et mois en euros ; lent, cash et bonus sont en unités, le reste est recopié tel quel. */
    result({ lent, cash, bonus = 0, keys = ['capital', 'interest'], totals = {}, ...rest }) {
      const list = [...months.values()];
      const total = (key) => euros(list.reduce((s, m) => s + (m[key] ?? 0), 0));
      const details = {
        date: values.at(-1)?.date ?? '',
        ...(lent !== undefined && { lent: euros(lent) }),
        ...(cash !== undefined && { cash: euros(cash) }),
        ...rest,
        ...Object.fromEntries(keys.map((key) => [key, total(key)])),
        ...totals, // donnés par le relevé lui-même quand tout ne peut pas être placé dans un mois
        bonus: euros(bonus),
        months: list.map((m) => ({ month: m.month, ...Object.fromEntries(keys.map((key) => [key, euros(m[key] ?? 0)])) })),
      };
      return { values, flows, skipped: 0, details: { [id]: details } };
    },
  };
}

const byDay = (operations) => groupBy(operations, ([date]) => date);

/**
 * Réunit les opérations déjà importées et celles du fichier, ce qui permet d'importer par périodes.
 * Pour une date présente des deux côtés, on garde la version la plus fournie.
 */
export function combine(known, added) {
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

export const incomplete = () => new Error('export incomplet : commencez par les opérations depuis l’ouverture du compte.');

/**
 * Rejoue des opérations [date, code, prêt, montant signé], groupées par jour, et tient liquidités et capital prêté.
 * V : dépôt, R : retrait, I : investissement, C : capital récupéré, T : intérêts, X : impôt retenu, B : prime nette, F : frais.
 * La valeur du compte est la somme des deux soldes. Renvoie les soldes, les primes et le reste dû par prêt.
 */
export function replay(compte, days, unit) {
  if (!days[0][1].some(([, code]) => code === 'V')) throw incomplete();
  const loans = new Map();
  let cash = 0;
  let lent = 0;
  let bonus = 0;
  const lend = (loan, amount) => {
    loans.set(loan, (loans.get(loan) ?? 0) + amount);
    lent += amount;
  };
  const actions = {
    V: (date, loan, amount) => compte.flow(date, 'versement', amount),
    R: (date, loan, amount) => compte.flow(date, 'retrait', amount),
    I(date, loan, amount) { lend(loan, -amount); compte.month(date, { capital: 0 }); },
    C(date, loan, amount) { lend(loan, -amount); compte.month(date, { capital: amount }); },
    T: (date, loan, amount) => compte.month(date, { interest: amount }),
    X: (date, loan, amount) => compte.month(date, { tax: -amount }),
    B: (date, loan, amount) => { bonus += amount; },
    F: () => {}, // les frais ne font que diminuer les liquidités
  };
  for (const [date, operations] of days) {
    for (const [, code, loan, amount] of operations) {
      cash += amount;
      actions[code](date, loan, amount);
    }
    // Un solde négatif en fin de journée trahit un historique troué ; marge d'un euro pour les arrondis.
    if (cash < -unit || lent < -unit) throw incomplete();
    compte.value(date, cash + lent);
  }
  return { cash, lent, bonus, loans };
}

/** Prêts en cours et remboursés ; rien si le fichier ne contient pas l'achat de chaque prêt remboursé. */
function loanCounts(lines, unit) {
  const left = new Map();
  for (const { code, investment, amount } of lines) if (code === 'I') left.set(investment, (left.get(investment) ?? 0) - amount);
  for (const { code, investment, amount } of lines) {
    if (code !== 'C') continue;
    if (!left.has(investment)) return {};
    left.set(investment, left.get(investment) - amount);
  }
  const openLoans = [...left.values()].filter((v) => v > unit / 1000).length; // les restes d'arrondi ne comptent pas
  return { openLoans, closedLoans: left.size - openLoans };
}

/**
 * Pour les relevés d'une ligne par opération, très longs. lines : { date, code, investment, amount en unités (100 par euro par défaut) }.
 * On n'enregistre qu'un total par jour et par code : le détail pèserait des centaines de kilo-octets.
 */
export function fromLines(organisme, lines, known, { unit = 100, keys } = {}) {
  if (!lines.length) return { values: [], flows: [], skipped: 0 };
  const totals = [...groupBy(lines, (l) => `${l.date}|${l.code}`).values()]
    .map((list) => [list[0].date, list[0].code, '', list.reduce((s, l) => s + l.amount, 0)]);
  const days = combine(known, totals);

  const compte = account(organisme, unit);
  const { cash, lent, bonus } = replay(compte, days, unit);
  return compte.result({ lent, cash, bonus, keys, ...loanCounts(lines, unit), operations: days.flatMap(([, operations]) => operations) });
}

/**
 * Pour un compte d'épargne sans prêts, relevé opération par opération : la valeur est le solde.
 * lines : [date, code, '', montant en unités] ; un total par jour et par code est enregistré.
 */
export function fromSavings(organisme, lines, known, unit) {
  if (!lines.length) return { values: [], flows: [], skipped: 0 };
  const totals = [...groupBy(lines, ([date, code]) => `${date}|${code}`).values()]
    .map((list) => [list[0][0], list[0][1], '', list.reduce((s, l) => s + l[3], 0)]);
  const days = combine(known, totals);

  const compte = account(organisme, unit);
  const { cash, bonus } = replay(compte, days, unit);
  return compte.result({ cash, bonus, keys: ['interest'], operations: days.flatMap(([, operations]) => operations) });
}
