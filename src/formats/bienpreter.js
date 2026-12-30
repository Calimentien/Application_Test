// Export « opérations » de Bienprêter : le détail d'un remboursement est dans ses colonnes.
import { releve, unitsOf } from './releve.js';

const CODES = {
  'intention de pret acceptee': 'I', 'depot de fonds': 'V', 'retrait de fonds': 'R', bonus: 'B', incident: 'F', 'prelevements fiscaux': 'F',
  'remboursement mensuel': 'C', 'remboursement mensuel (new)': 'C', 'remboursement anticipe partiel': 'C', 'remboursement anticipe total': 'C',
};

export const bienPreter = releve({
  organisme: 'Bienprêter', category: 'Crowdlending', taxes: 'net', keys: ['capital', 'interest', 'tax'], detailed: true,
  columns: {
    type: 'Opération', loan: 'N°Contrat', date: 'Date', amount: 'Montant',
    capital: 'Capital remboursé', interest: 'Intérêts remboursés', tax: 'Prélèvements fiscaux et sociaux',
  },
  moves({ type, ...cells }, amount) {
    const code = CODES[type];
    if (code !== 'C') return code && [[code, amount]];
    // L'impôt annoncé ici est débité par une ligne « Prélèvements fiscaux » : F compense, les liquidités ne bougent que du montant.
    const [capital, interest, tax] = [cells.capital, cells.interest, cells.tax].map((cell) => unitsOf(cell));
    return [['C', capital], ['T', interest], ['X', -tax], ['F', amount - capital - interest + tax]];
  },
});
