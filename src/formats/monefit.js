// Relevé Monefit (CSV ou Excel) : des gains quotidiens, avec huit décimales.
import { releve, unitsOf } from './releve.js';

const UNIT = 1e8;
const CODES = { 'fonds ajoutes': 'V', 'fonds retires': 'R', 'gains percus': 'T', bonus: 'B' };

export const monefit = releve({
  organisme: 'Monefit', category: 'Crowdlending', taxes: 'brut', unit: UNIT, keys: ['interest'],
  columns: { date: 'Date', type: 'Détails', amount: 'Montant', fee: 'Frais', balance: 'Patrimoine total', currency: 'Devise' },
  // Les frais sont à part du montant : ils diminuent le solde.
  moves: ({ type, fee }, amount) => CODES[type] && [[CODES[type], amount], ['F', -Math.abs(unitsOf(fee, UNIT))]],
});
