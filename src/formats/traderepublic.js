// Export des opérations Trade Republic (CSV ou Excel) : le compte espèces, ses virements et ses intérêts avec l'impôt retenu.
import { releve, unitsOf } from './releve.js';

/** Le code du montant de la ligne. Les titres achetés ne sont pas suivis. */
function codeOf(category, type) {
  if (category === 'CASH') {
    if (type === 'interest_payment') return 'T';
    if (type.endsWith('_inbound')) return 'V';
    if (type.includes('outbound')) return 'R';
  }
  throw new Error(`opération Trade Republic non prise en charge : « ${category} ${type} » (seul le compte espèces est suivi).`);
}

export const tradeRepublic = releve({
  organisme: 'Trade Republic', category: 'Livrets', taxes: 'net', keys: ['interest', 'tax'],
  columns: { date: 'datetime', category: 'category', type: 'type', amount: 'amount', fee: 'fee', tax: 'tax', currency: 'currency' },
  // L'impôt et les frais sont à part du montant, qui est donc brut.
  moves: ({ category, type, tax, fee }, amount) => [[codeOf(category, type), amount], ['X', unitsOf(tax)], ['F', -Math.abs(unitsOf(fee))]],
});
