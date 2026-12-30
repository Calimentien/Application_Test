// Transactions Maclear : une ligne par opération (Date, Details, Amount, Currency).
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromLines } from './compte.js';

const ORGANISME = 'Maclear';
const COLUMNS = ['date', 'details', 'amount', 'currency'];
const LOAN = /\bpj\d+\b/;
// Début du libellé → code de « replay » (compte.js) ; '' : sans effet (une réservation précède son investissement).
const CODES = [
  [/^deposit$/, 'V'], [/^withdraw/, 'R'], [/^investment /, 'I'], [/^secondary market buy /, 'I'], [/^reserved /, ''],
  [/^principal repayment /, 'C'], [/^interest payment /, 'T'], [/(cashback|bonus|referral)/, 'B'], [/^secondary market profit /, 'P'],
];
// Au-delà de cette part de l'investissement qu'elle accompagne, une ligne n'est pas une prime.
const BONUS_SHARE = 0.1;

const text = (cell) => normalize(String(cell ?? '').replace('\uFEFF', ''));
const header = (rows) => COLUMNS.every((title, i) => text(rows[0]?.[i]) === title);
/** Ces quatre titres sont courants : il faut aussi un prêt désigné à la manière de Maclear. */
export const isMaclear = (rows) => header(rows) && rows.some((r) => LOAN.test(text(r[1])));

/** Le résumé par totaux ne date rien : on demande la liste des transactions. */
export const isMaclearSummary = (rows) => text(rows[0]?.[0]) === 'summary transaction' && /^opening balance \(/.test(text(rows[1]?.[0]));

function lineOf([time, detail, value, currency]) {
  const label = text(detail);
  const code = CODES.find(([start]) => start.test(label))?.[1];
  if (code === undefined) throw new Error(`type d’opération Maclear inconnu : « ${detail} ».`);
  const date = parseDate(time);
  const amount = parseNumber(value);
  if (!date || amount === null || text(currency) !== 'eur') throw new Error('une ligne n’a pas de date ou de montant en euros lisible.');
  return { date, code, investment: label.match(LOAN)?.[0] ?? '', amount: Math.round(amount * 100) };
}

/** Un placement financé par Maclear : il augmente le capital prêté sans rien retirer des liquidités, et compte en prime. */
const offered = (line, amount) => [{ ...line, code: 'I', amount: -amount }, { ...line, code: 'B', amount }];

/**
 * Maclear ajoute parfois à un investissement une petite somme qu'il offre, sur une seconde ligne le même jour
 * (parfois une seconde plus tard) et sans libellé particulier. L'achat à prix réduit sur le marché secondaire fonctionne de la même façon.
 */
function withBonuses(lines) {
  const largest = new Map([...groupBy(lines.filter((l) => l.code === 'I'), (l) => `${l.date}|${l.investment}`)]
    .map(([key, list]) => [key, Math.max(...list.map((l) => -l.amount))]));
  return lines.flatMap((line) => {
    if (line.code === 'P') return offered(line, line.amount);
    const main = line.code === 'I' ? largest.get(`${line.date}|${line.investment}`) : 0;
    return main && -line.amount <= main * BONUS_SHARE ? offered(line, -line.amount) : [line];
  });
}

/** `known` : les totaux par jour des imports précédents ; ceux d'un ancien résumé (codes S et L) sont abandonnés. */
export function readMaclear(rows, known = []) {
  const lines = rows.slice(1).filter((r) => text(r[1])).map(lineOf).filter((l) => l.code);
  const kept = known.some(([, code]) => code === 'S') ? [] : known;
  // rewrites : les relevés et mouvements tirés d'un ancien résumé sont remplacés.
  return fromLines(ORGANISME, withBonuses(lines), kept, { extra: { rewrites: 1 } });
}
