// Transactions Maclear : une ligne par opération (Date, Details, Amount, Currency).
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { releve } from './releve.js';

const LOAN = /\bpj\d+\b/;
// Début du libellé → code ; '' : sans effet (une réservation précède son investissement) ; P : prime, voir withBonuses.
const CODES = [
  [/^deposit$/, 'V'], [/^withdraw/, 'R'], [/^investment /, 'I'], [/^secondary market buy /, 'I'], [/^reserved /, ''],
  [/^principal repayment /, 'C'], [/^interest payment /, 'T'], [/(cashback|bonus|referral)/, 'B'], [/^secondary market profit /, 'P'],
];
// Au-delà de cette part de l'investissement qu'elle accompagne, une ligne n'est pas une prime.
const BONUS_SHARE = 0.1;

/** Un placement financé par Maclear : il augmente le capital prêté sans rien retirer des liquidités, et compte en prime. */
const offered = ([date, , loan], amount) => [[date, 'I', loan, -amount], [date, 'B', '', amount]];

/**
 * Maclear ajoute parfois à un investissement une petite somme qu'il offre, sur une seconde ligne le même jour
 * (parfois une seconde plus tard) et sans libellé particulier. L'achat à prix réduit sur le marché secondaire fonctionne de la même façon.
 */
function withBonuses(operations) {
  const largest = new Map([...groupBy(operations.filter(([, code]) => code === 'I'), ([date, , loan]) => `${date}|${loan}`)]
    .map(([key, list]) => [key, Math.max(...list.map((o) => -o[3]))]));
  return operations.flatMap((operation) => {
    const [date, code, loan, amount] = operation;
    if (code === 'P') return offered(operation, amount);
    return code === 'I' && -amount <= largest.get(`${date}|${loan}`) * BONUS_SHARE ? offered(operation, -amount) : [operation];
  });
}

const format = releve({
  organisme: 'Maclear', category: 'Crowdlending', taxes: 'brut',
  columns: { date: 'Date', type: 'Details', amount: 'Amount', currency: 'Currency' },
  // Ces quatre titres sont courants : il faut aussi un prêt désigné à la manière de Maclear.
  accepts: (lines) => lines.some((l) => LOAN.test(normalize(l.type))),
  moves({ type }, amount) {
    const code = CODES.find(([start]) => start.test(type))?.[1];
    return code === undefined ? null : [[code, amount, type.match(LOAN)?.[0]]];
  },
  adjust: withBonuses,
  extra: () => ({ rewrites: 1 }), // remplace les relevés et mouvements tirés d'un ancien résumé
  refusal: (rows) => (normalize(rows[0]?.[0]) === 'summary transaction' && /^opening balance \(/.test(normalize(rows[1]?.[0]))
    ? 'résumé Maclear : ses totaux ne sont pas datés, exportez plutôt la liste des transactions.' : null),
});

export const maclear = {
  ...format,
  // « S » : une opération tirée d'un ancien résumé, que la liste des transactions remplace.
  read: (rows, known = []) => format.read(rows, known.filter(([, code]) => code !== 'S')),
};
