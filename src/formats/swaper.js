// Relevé de compte Swaper (« Account statement »).
import { releve, table } from './releve.js';

/** Certains exports répètent toutes leurs lignes une seconde fois. */
function withoutRepeat(lines) {
  const half = lines.length / 2;
  const text = (cells) => Object.values(cells).join('|');
  const same = Number.isInteger(half) && half > 1 && lines.slice(0, half).every((l, i) => text(l) === text(lines[half + i]));
  return same ? lines.slice(0, half) : lines;
}

export const swaper = releve({
  organisme: 'Swaper', category: 'Crowdlending', taxes: 'brut', unit: 1e8, detailed: true,
  columns: { date: 'Booking date', type: 'Transaction type', amount: 'Amount', loan: 'Loan number', originator: 'Loan originator' },
  codes: {
    funding: 'V', withdrawal: 'R', investment: 'I', investment_sell: 'C', extension_interest: 'T',
    repayment_principal: 'C', buyback_principal: 'C', repayment_interest: 'T', buyback_interest: 'T',
  },
  lines: withoutRepeat,
  // L'autre export, la liste des prêts en cours, n'a ni dépôts ni prêts remboursés.
  refusal: (rows) => (table(rows, { loan: 'Loan number', status: 'Loan progress status', amount: 'Own amount' })
    ? 'liste des prêts en cours Swaper : importez plutôt le relevé de compte (« Account statement »).' : null),
});
