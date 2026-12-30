// Relevé des transactions Modena (« Vault ») : un revenu par jour, avec quatre décimales.
import { normalize } from '../import.js';
import { releve } from './releve.js';

export const modena = releve({
  organisme: 'Modena', category: 'Crowdlending', taxes: 'brut', unit: 10000, keys: ['interest'],
  columns: { type: 'Transaction type', date: 'Date', amount: 'Amount' },
  codes: { deposit: 'V', withdrawal: 'R', 'vault daily revenue': 'T', 'signup bonus': 'B' },
  // Ces trois titres sont courants : il faut aussi une opération propre à Modena.
  accepts: (lines) => lines.some((l) => ['vault daily revenue', 'signup bonus'].includes(normalize(l.type))),
});
