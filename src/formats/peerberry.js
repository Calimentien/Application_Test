// Relevé des transactions PeerBerry.
import { releve } from './releve.js';

export const peerBerry = releve({
  organisme: 'PeerBerry', category: 'Crowdlending', taxes: 'brut', unit: 1e8, detailed: true,
  columns: { date: 'Date', type: 'Type', amount: 'Amount', loan: 'Loan ID', currency: 'Currency', status: 'Loan Status' },
  codes: {
    deposit: 'V', withdrawal: 'R', investment: 'I',
    repayment_principal: 'C', buyback_principal: 'C', repayment_interest: 'T', buyback_interest: 'T',
  },
});
