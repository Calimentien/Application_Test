// Export de Debitum : un classeur dont la feuille « Detailed Balance » a une ligne par opération.
import { releve, unitsOf } from './releve.js';

const UNIT = 1e8;
const CODES = {
  deposit: 'V', withdrawal: 'R', investment: 'I', tax: 'X', affiliate: 'B', cashback: 'B',
  subscription: '', // une réservation : l'argent part avec la ligne « INVESTMENT » qui la suit
};

export const debitum = releve({
  organisme: 'Debitum', category: 'Crowdlending', taxes: 'net', workbook: true, unit: UNIT, keys: ['capital', 'interest', 'tax'], detailed: true,
  columns: {
    date: 'Date', loan: 'Asset ID', type: 'Transaction Type', amount: 'Total Turnover',
    capital: 'Principal Repaid', interest: 'Interest Repaid', penalty: 'Penalty Repaid', boost: 'Interest Boost Repaid',
  },
  moves({ type, ...cells }, amount) {
    if (type !== 'repayment') return type in CODES ? [[CODES[type], amount]] : null;
    const parts = [['C', cells.capital], ['T', cells.interest], ['T', cells.penalty], ['B', cells.boost]].map(([code, cell]) => [code, unitsOf(cell, UNIT)]);
    // Un remboursement doit être entièrement expliqué par ses colonnes, au centime près.
    if (Math.abs(parts.reduce((sum, [, part]) => sum + part, 0) - amount) > UNIT / 100) {
      throw new Error('remboursement Debitum : son total ne correspond pas à son détail.');
    }
    return parts;
  },
});
