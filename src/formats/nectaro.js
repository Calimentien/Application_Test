// Export de Nectaro : un classeur avec le relevé de compte (une ligne par opération) et le portefeuille.
import { parseNumber } from '../parse.js';
import { releve, table } from './releve.js';

/** Les ordres du portefeuille : ceux encore en cours ont un solde de clôture. null sans cette feuille. */
const portfolio = (sheets) => sheets.map((s) => table(s.data, { isin: 'Code ISIN', left: 'Solde de clôture' })).find(Boolean)?.filter((o) => o.isin);

export const nectaro = releve({
  organisme: 'Nectaro', category: 'Crowdlending', taxes: 'net', workbook: true, unit: 1e8, keys: ['capital', 'interest', 'tax'], detailed: true,
  columns: { date: 'Date', type: 'Type', label: 'Libellé', amount: 'Montant' },
  codes: {
    deposit: 'V', withdrawal: 'R', investment: 'I', principal: 'C', interest: 'T', taxation: 'X',
    reward: 'B', reward_taxation: 'B', correction_in: 'B',
  },
  accepts: (lines, sheets) => Boolean(portfolio(sheets)),
  extra(sheets) {
    const orders = portfolio(sheets);
    const openLoans = orders.filter((o) => parseNumber(o.left) > 0).length;
    return { openLoans, closedLoans: orders.length - openLoans };
  },
});
