// Extraction d'un placement ou d'un prêt au format CSV, lisible par Excel en français.
import { holderOf, nameOf } from './banks.js';

// Point-virgule et virgule décimale. Un texte commençant par = + - @ serait exécuté comme formule : on le neutralise.
const cell = (value) => {
  if (typeof value === 'number') return value.toFixed(2).replace('.', ',');
  const text = String(value ?? '').replace(/^(?=[=+\-@\t\r])/, '\'');
  return /[;"\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const date = (iso) => iso.split('-').reverse().join('/');
// La marque d'ordre des octets fait reconnaître les accents par Excel.
const csv = (rows) => `\uFEFF${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;

const KINDS = { versement: 'Versement', retrait: 'Retrait', revenu: 'Revenu' };

/** « part » : le résultat d'extract() pour un prêt ou un organisme. */
export function toCsv(part) {
  const loan = Object.values(part.loans ?? {})[0];
  // Mêmes colonnes qu'un tableau d'amortissement : le fichier peut être réimporté comme échéancier.
  if (loan) {
    return csv([['Date', 'Mensualité', 'Capital', 'Intérêts', 'Assurance', 'Capital restant dû'],
      ...loan.schedule.map(([day, ...amounts]) => [date(day), ...amounts])]);
  }
  const lines = [
    ...part.values.map((v) => [v.date, v.id, 'Valeur', v.value]),
    ...part.flows.map((f) => [f.date, f.id, KINDS[f.kind], f.amount]),
  ].sort((a, b) => a[0].localeCompare(b[0]));
  return csv([['Date', 'Organisme', 'Placement', 'Type', 'Montant'],
    ...lines.map(([day, id, kind, amount]) => [date(day), holderOf(part.placements[id]), nameOf(part.placements[id]), kind, amount])]);
}
