// Relevé Hive5 : tous les montants sont positifs, et un remboursement ne dit pas sa part de capital.
import { releve } from './releve.js';

const CODES = { deposit: 'V', withdrawal: 'R', investment: 'I', repayment: 'P' };

export const hive5 = releve({
  organisme: 'Hive5', category: 'Crowdlending', taxes: 'brut', unit: 1e8, detailed: true,
  columns: { id: 'ID', date: 'Date', type: 'Payment type', amount: 'Amount', loan: 'Investment ID', currency: 'Currency' },
  moves({ type }, amount) {
    const code = CODES[type];
    return code && [[code, 'RI'.includes(code) ? -Math.abs(amount) : Math.abs(amount)]];
  },
});
