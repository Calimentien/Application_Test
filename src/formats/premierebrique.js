// Export de La Première Brique : un classeur avec une feuille par type de prêt et l'échéancier des revenus.
// Ni dépôts, ni retraits, ni liquidités : on suit l'argent placé dans les projets et ce qu'ils rendent.
import { normalize } from '../import.js';
import { parseDate } from '../parse.js';
import { account } from './compte.js';
import { table, unitsOf } from './releve.js';

const ORGANISME = 'La Première Brique';

const LOANS = { name: 'Nom du projet', status: 'Statut', amount: 'Montant investi', signed: 'Date de signature', collected: 'Date de collecte' };
const REVENUES = { name: 'Projet', status: 'Statut', total: 'Montant à payer', capital: 'Part du capital', paid: 'Date de paiement' };

/** Les lignes de toutes les feuilles de ce modèle, ou null s'il n'y en a pas. */
function rowsOf(sheets, columns) {
  const found = sheets.map((s) => table(s.data, columns)).filter(Boolean);
  return found.length ? found.flat().filter((r) => normalize(r.name)) : null;
}

function dateOf(...cells) {
  const date = cells.map((c) => parseDate(c)).find(Boolean);
  if (!date) throw new Error('une ligne n’a pas de date lisible.');
  return date;
}

function read(sheets) {
  const compte = account(ORGANISME);
  const loans = rowsOf(sheets, LOANS).filter((l) => !normalize(l.status).startsWith('annul'));
  const operations = loans.map((l) => ({ date: dateOf(l.signed, l.collected), name: normalize(l.name), invested: unitsOf(l.amount) }));
  for (const r of rowsOf(sheets, REVENUES)) {
    if (normalize(r.status) !== 'payee' || !unitsOf(r.total)) continue;
    operations.push({ date: dateOf(r.paid), name: normalize(r.name), capital: unitsOf(r.capital), income: unitsOf(r.total) - unitsOf(r.capital) });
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

export const premiereBrique = {
  organisme: ORGANISME, category: 'Crowdfunding', taxes: 'brut', workbook: true,
  matches: (sheets) => Boolean(rowsOf(sheets, LOANS) && rowsOf(sheets, REVENUES)), read,
};
