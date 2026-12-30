// Relevé de compte Lendermarket (Excel ou CSV) : des dizaines de milliers de lignes.
import { releve } from './releve.js';

export const lendermarket = releve({
  organisme: 'Lendermarket', category: 'Crowdlending', taxes: 'brut',
  columns: { date: 'Record Date', loan: 'Investment ID', originator: 'Loan Originator', type: 'Payment Type', amount: 'Amount' },
  codes: {
    deposit: 'V', withdrawal: 'R', investment: 'I', 'campaign rewards and bonuses': 'B',
    'loan repayment principal received': 'C', 'loan buyback principal received': 'C',
    'loan repayment interest received': 'T', 'loan repayment delayed interest received': 'T',
    'loan buyback interest received': 'T', 'loan buyback delayed interest received': 'T',
    'loan extension interest received': 'T',
  },
});
