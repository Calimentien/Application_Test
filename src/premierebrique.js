// Export de La Première Brique : un classeur avec une feuille par type de prêt et l'échéancier des revenus.
// Ni dépôts, ni retraits, ni liquidités : on suit l'argent placé dans les projets et ce qu'ils rendent.
import { normalize } from './import.js';
import { parseDate, parseNumber } from './parse.js';

export const ORGANISME = 'La Première Brique';

const LOANS = { name: 'nom du projet', status: 'statut', amount: 'montant investi', signed: 'date de signature', collected: 'date de collecte' };
const REVENUES = { name: 'projet', status: 'statut', total: 'montant a payer', capital: 'part du capital', paid: 'date de paiement' };

/** Lignes d'une feuille, lues par nom de colonne ; les titres peuvent être précédés d'une note. null sinon. */
function table(rows, columns) {
  const entries = Object.entries(columns);
  for (let head = 0; head < Math.min(rows.length, 3); head++) {
    const headers = rows[head].map((h) => normalize(h));
    const index = entries.map(([, label]) => headers.findIndex((h) => h === label || h.startsWith(`${label} (`)));
    if (index.every((i) => i >= 0)) {
      return rows.slice(head + 1).map((r) => Object.fromEntries(entries.map(([key], i) => [key, r[index[i]]])))
        .filter((r) => normalize(r.name));
    }
  }
  return null;
}

const tables = (sheets, columns) => sheets.map((s) => table(s.data, columns)).filter(Boolean);
export const isPremiereBrique = (sheets) => tables(sheets, LOANS).length > 0 && tables(sheets, REVENUES).length > 0;

const cents = (cell) => Math.round((parseNumber(cell) ?? 0) * 100);
function dateOf(...cells) {
  const date = cells.map((c) => parseDate(c)).find(Boolean);
  if (!date) throw new Error('une ligne n’a pas de date lisible.');
  return date;
}

export function readPremiereBrique(sheets) {
  const base = { id: `${ORGANISME}|${ORGANISME}`, organisme: ORGANISME, name: ORGANISME };
  const loans = tables(sheets, LOANS).flat().filter((l) => !normalize(l.status).startsWith('annul'));
  const operations = loans.map((l) => ({ date: dateOf(l.signed, l.collected), name: normalize(l.name), invested: cents(l.amount) }));
  for (const r of tables(sheets, REVENUES).flat()) {
    if (normalize(r.status) !== 'payee' || !cents(r.total)) continue;
    operations.push({ date: dateOf(r.paid), name: normalize(r.name), capital: cents(r.capital), income: cents(r.total) - cents(r.capital) });
  }
  // À date égale, le placement précède ses remboursements.
  operations.sort((a, b) => a.date.localeCompare(b.date) || !a.invested - !b.invested);

  const open = new Map(); // capital restant dû par projet
  const months = new Map();
  const values = [];
  const flows = [];
  const flow = (date, kind, amount) => { if (amount > 0) flows.push({ ...base, date, kind, amount: amount / 100 }); };
  let lent = 0;
  operations.forEach(({ date, name, invested, capital, income }, i) => {
    if (invested !== undefined) {
      open.set(name, (open.get(name) ?? 0) + invested);
      lent += invested;
      flow(date, 'versement', invested);
    } else {
      // Une marge d'un euro pour les arrondis ; au-delà, un prêt manque dans les feuilles.
      if (!open.has(name) || open.get(name) - capital < -100) throw new Error(`export incohérent : « ${name} » rembourse plus que le montant investi.`);
      open.set(name, open.get(name) - capital);
      lent -= capital;
      flow(date, 'retrait', capital);
      flow(date, 'revenu', income);
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month, capital: 0, interest: 0 };
      m.capital += capital;
      m.interest += income;
      months.set(month, m);
    }
    if (operations[i + 1]?.date !== date) values.push({ ...base, date, value: lent / 100 });
  });

  const list = [...months.values()];
  const total = (key) => list.reduce((s, m) => s + m[key], 0) / 100;
  const repaid = loans.filter((l) => normalize(l.status) === 'remboursee').length;
  const details = {
    date: values.at(-1)?.date ?? '',
    lent: lent / 100,
    openLoans: loans.length - repaid,
    closedLoans: repaid,
    capital: total('capital'), interest: total('interest'), bonus: 0,
    months: list.map((m) => ({ month: m.month, capital: m.capital / 100, interest: m.interest / 100 })),
  };
  return { values, flows, skipped: 0, details: { [base.id]: details } };
}
