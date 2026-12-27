// Export « opérations » de Bienprêter : pas de valeur à une date, on la reconstitue ligne par ligne.
import { normalize } from './import.js';
import { parseDate, parseNumber } from './parse.js';

export const ORGANISME = 'Bienprêter';

const COLUMNS = {
  type: 'operation', contract: 'n°contrat', date: 'date', amount: 'montant',
  capital: 'capital rembourse', interest: 'interets rembourses', tax: 'prelevements fiscaux et sociaux',
};
const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(label)]));
};

export const isBienPreter = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

const LOAN = 'intention de pret acceptee';
const KNOWN = new Set([LOAN, 'depot de fonds', 'retrait de fonds', 'bonus', 'incident', 'prelevements fiscaux',
  'remboursement mensuel', 'remboursement mensuel (new)', 'remboursement anticipe partiel', 'remboursement anticipe total']);
const cents = (cell) => Math.round((parseNumber(cell) ?? 0) * 100);

/**
 * Valeur du compte = liquidités (somme de la colonne Montant) + capital prêté non remboursé.
 * Les montants sont additionnés en centimes.
 */
export function readBienPreter(rows) {
  const col = columnsOf(rows);
  const base = { id: `${ORGANISME}|${ORGANISME}`, organisme: ORGANISME, name: ORGANISME };
  const operations = rows.slice(1).filter((r) => normalize(r[col.type])).map((r) => {
    const type = normalize(r[col.type]);
    if (!KNOWN.has(type)) throw new Error(`type d’opération Bienprêter inconnu : « ${r[col.type]} ».`);
    const date = parseDate(r[col.date]);
    if (!date) throw new Error('une ligne n’a pas de date lisible.');
    return { type, date, row: r };
  }).sort((a, b) => a.date.localeCompare(b.date));

  let cash = 0;
  const open = new Map(); // capital restant dû par contrat
  const flows = [];
  const values = [];
  const months = new Map();
  let bonus = 0;

  operations.forEach(({ type, date, row }, i) => {
    const amount = cents(row[col.amount]);
    const contract = String(row[col.contract] ?? '').trim();
    cash += amount;
    if (type === LOAN) open.set(contract, (open.get(contract) ?? 0) - amount);
    if (type === 'depot de fonds') flows.push({ ...base, date, kind: 'versement', amount: Math.abs(amount) / 100 });
    if (type === 'retrait de fonds') flows.push({ ...base, date, kind: 'retrait', amount: Math.abs(amount) / 100 });
    if (type === 'bonus') bonus += amount;
    if (type.startsWith('remboursement')) {
      const capital = cents(row[col.capital]);
      open.set(contract, (open.get(contract) ?? 0) - capital);
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month, capital: 0, interest: 0, tax: 0 };
      m.capital += capital;
      m.interest += cents(row[col.interest]);
      m.tax += cents(row[col.tax]);
      months.set(month, m);
    }
    if (operations[i + 1]?.date === date) return;
    // Fin de journée : un solde négatif trahit un export qui ne commence pas à l’ouverture.
    if (cash < 0 || [...open.values()].some((left) => left < 0)) {
      throw new Error('export incomplet : téléchargez toutes les opérations depuis l’ouverture du compte.');
    }
    const lent = [...open.values()].reduce((s, v) => s + v, 0);
    values.push({ ...base, date, value: (cash + lent) / 100 });
  });

  const list = [...months.values()].map((m) => ({ month: m.month, capital: m.capital / 100, interest: m.interest / 100, tax: m.tax / 100 }));
  const total = (key) => [...months.values()].reduce((s, m) => s + m[key], 0) / 100;
  const loans = [...open.values()];
  const details = {
    date: values.at(-1)?.date ?? '',
    lent: loans.reduce((s, v) => s + v, 0) / 100,
    openLoans: loans.filter((v) => v > 0).length,
    closedLoans: loans.filter((v) => v === 0).length,
    cash: cash / 100,
    capital: total('capital'), interest: total('interest'), tax: total('tax'), bonus: bonus / 100,
    months: list,
  };
  return { values, flows, skipped: 0, details: { [base.id]: details } };
}
