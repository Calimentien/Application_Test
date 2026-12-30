// Relevé de compte Afranga : les intérêts y sont bruts, avec la retenue à la source.
import { releve, unitsOf } from './releve.js';

// Le début du libellé donne l'opération.
const CODES = [
  ['fonds deposes', 'V'], ['fonds retires', 'R'], ['investissements dans', 'I'], ['principal recu', 'C'], ['interets recus', 'T'], ['bonus', 'B'],
];

export const afranga = releve({
  organisme: 'Afranga', category: 'Crowdlending', taxes: 'net', keys: ['capital', 'interest', 'tax'], detailed: true,
  columns: {
    date: 'Date', transaction: 'ID de transaction', loan: 'ID du prêt', type: 'Détails',
    gross: 'Montant brut', withheld: 'Retenue à la source', amount: 'Montant net',
  },
  /** Une ligne d'intérêts donne le montant brut puis la retenue : les liquidités reçoivent le net. */
  moves({ type, gross }, net) {
    const code = CODES.find(([start]) => type.startsWith(start))?.[1];
    if (code !== 'T') return code && [[code, net]];
    const interest = unitsOf(gross) || net;
    return [['T', interest], ['X', net - interest]];
  },
});
