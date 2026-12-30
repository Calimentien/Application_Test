// Relevé de compte Twino : un classeur dont une feuille liste les mouvements des deux portefeuilles.
import { releve, unknown } from './releve.js';

const ORGANISME = 'Twino';
const TYPES = { wallet_transfer: '', funding: 'V', withdrawal: 'R' }; // un transfert entre portefeuilles ne compte pas
const DETAILS = { interest: 'T', withholding_tax: 'X' };

export const twino = releve({
  organisme: ORGANISME, category: 'Crowdlending', taxes: 'net', workbook: true, unit: 1e8, keys: ['capital', 'interest', 'tax'],
  columns: { date: 'Processing Date', type: 'Type', detail: 'Description', loan: 'Loan Number', isin: 'ISIN', amount: 'Amount, EUR', wallet: 'Wallet' },
  /** Pour un prêt, le libellé dit ce qu'est le montant, quel que soit le type de remboursement. */
  moves({ type, detail }, amount) {
    const text = String(detail ?? '').trim().toLowerCase();
    const code = TYPES[type] ?? (text === 'principal' ? (amount < 0 ? 'I' : 'C') : DETAILS[text]);
    if (code === undefined) throw unknown(ORGANISME, `${type} ${text}`);
    return [[code, amount]];
  },
});
