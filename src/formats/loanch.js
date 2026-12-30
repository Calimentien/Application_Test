// Relevé des transactions Loanch (Excel ou CSV).
import { releve } from './releve.js';

export const loanch = releve({
  organisme: 'Loanch', category: 'Crowdlending', taxes: 'brut',
  columns: { date: 'date', amount: 'amount', type: 'transaction_type', loan: 'investment_id', number: 'loan_id' },
  codes: { deposit: 'V', withdrawal: 'R', 'placed investment': 'I', 'paid principal': 'C', 'paid interest': 'T', bonus: 'B' },
});
