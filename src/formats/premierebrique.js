// Export de La Première Brique : un classeur avec une feuille par type de prêt et l'échéancier des revenus.
// Ni dépôts, ni retraits, ni liquidités : on suit l'argent placé dans les projets et ce qu'ils rendent.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account } from './compte.js';

const ORGANISME = 'La Première Brique';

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
  const compte = account(ORGANISME);
  const loans = tables(sheets, LOANS).flat().filter((l) => !normalize(l.status).startsWith('annul'));
  const operations = loans.map((l) => ({ date: dateOf(l.signed, l.collected), name: normalize(l.name), invested: cents(l.amount) }));
  for (const r of tables(sheets, REVENUES).flat()) {
    if (normalize(r.status) !== 'payee' || !cents(r.total)) continue;
    operations.push({ date: dateOf(r.paid), name: normalize(r.name), capital: cents(r.capital), income: cents(r.total) - cents(r.capital) });
  }
  // À date égale, le placement précède ses remboursements.
  operations.sort((a, b) => a.date.localeCompare(b.date) || !a.invested - !b.invested);

  const open = new Map(); // capital restant dû par projet
  const flow = (date, kind, amount) => { if (amount > 0) compte.flow(date, kind, amount); };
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
      compte.month(date, { capital, interest: income });
    }
    if (operations[i + 1]?.date !== date) compte.value(date, lent);
  });

  const repaid = loans.filter((l) => normalize(l.status) === 'remboursee').length;
  return compte.result({ lent, openLoans: loans.length - repaid, closedLoans: repaid });
}
