// Relevé de compte Mintos en français (Excel ou CSV), avec de nombreuses décimales.
import { releve, unitsOf } from './releve.js';

const UNIT = 1e8;
const CODES = {
  depots: 'V', retrait: 'R', retraits: 'R', bonus: 'B', investissement: 'I', 'tax withholding': 'X',
  'principal percu': 'C', 'principal percu sur le rachat de pret': 'C',
  'interet percu': 'T', 'interets percus sur le rachat de pret': 'T', 'delayed interest income on transit rebuy': 'T',
  'frais du marche secondaire': 'F', 'mintos core fee': 'F', 'mintos custom loans fee': 'F',
};

export const mintos = releve({
  organisme: 'Mintos', category: 'Crowdlending', taxes: 'net', unit: UNIT, keys: ['capital', 'interest', 'tax'],
  columns: { date: 'Date', detail: 'Détails', amount: 'Mouvement', balance: 'Solde', currency: 'Devise', type: 'Type de paiement' },
  /**
   * Un dépôt par carte indique le montant crédité « après des frais » : ce qui a été versé les comprend.
   * Une transaction du marché secondaire est une vente (capital repris) ou un achat selon son signe.
   */
  moves({ type, detail }, amount) {
    if (type.startsWith('depot par carte')) {
      const fee = unitsOf(String(detail).match(/frais de ([\d.,]+) eur/i)?.[1], UNIT);
      return [['V', amount + fee], ['F', -fee]];
    }
    const code = type === 'transaction sur le marche secondaire' ? (amount < 0 ? 'I' : 'C') : CODES[type];
    return code && [[code, amount, String(detail ?? '').match(/^ISIN: [^)]*\)/)?.[0]]];
  },
});
