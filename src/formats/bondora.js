// Relevé de Bondora (Go & Grow) : une ligne par opération avec le solde qui suit.
import { releve, unitsOf } from './releve.js';

const TRANSFER = 'paiement sepa'; // versement ou retrait, selon la colonne remplie
const YIELD = 'rendements de go & grow';

export const bondora = releve({
  organisme: 'Bondora', category: 'Crowdlending', taxes: 'brut', workbook: true, keys: ['interest'], detailed: true,
  // Le « montant » lu est le solde : lui seul est rempli sur toutes les lignes.
  columns: { date: 'Jour du paiement', type: 'Type de paiement', in: 'Rentrant', out: 'Sortant', amount: 'Solde' },
  /** Le solde dit ce que fait chaque ligne : un déplacement entre objectifs ne le change pas et ne compte pas. */
  moves({ type, ...cells }, balance, previous) {
    const change = previous && balance - unitsOf(previous.amount);
    if (type !== TRANSFER && type !== YIELD) return change ? null : [];
    const amount = unitsOf(cells.in) - Math.abs(unitsOf(cells.out));
    if (change !== undefined && change !== amount) throw new Error('relevé Bondora incohérent : le solde ne suit pas les opérations.');
    return [[type === YIELD ? 'T' : amount < 0 ? 'R' : 'V', amount]];
  },
});
