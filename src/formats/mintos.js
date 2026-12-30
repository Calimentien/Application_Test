// Relevé de compte Mintos en français (Excel ou CSV) : une ligne par mouvement, avec de nombreuses décimales.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { fromLines } from './compte.js';

const ORGANISME = 'Mintos';
const COLUMNS = { date: 'Date', detail: 'Détails', amount: 'Mouvement', balance: 'Solde', currency: 'Devise', type: 'Type de paiement' };
// Les codes sont ceux de « replay » (compte.js).
const CODES = {
  depots: 'V', retrait: 'R', retraits: 'R', bonus: 'B', investissement: 'I', 'tax withholding': 'X',
  'principal percu': 'C', 'principal percu sur le rachat de pret': 'C',
  'interet percu': 'T', 'interets percus sur le rachat de pret': 'T', 'delayed interest income on transit rebuy': 'T',
  'frais du marche secondaire': 'F', 'mintos core fee': 'F', 'mintos custom loans fee': 'F',
};
const UNIT = 1e8;

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(normalize(label))]));
};
export const isMintos = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

const units = (value) => Math.round(value * UNIT);

/**
 * Un dépôt par carte indique le montant crédité « après des frais » : ce qui a été versé les comprend.
 * Une transaction du marché secondaire est une vente (capital repris) ou un achat selon son signe.
 */
function movements(type, amount, detail) {
  if (type.startsWith('depot par carte')) {
    const fee = units(parseNumber(detail.match(/frais de ([\d.,]+) eur/i)?.[1] ?? '0') ?? 0);
    return [['V', amount + fee], ...(fee ? [['F', -fee]] : [])];
  }
  if (type === 'transaction sur le marche secondaire') return [[amount < 0 ? 'I' : 'C', amount]];
  return CODES[type] ? [[CODES[type], amount]] : null;
}

function linesOf(row, col) {
  const date = parseDate(row[col.date]);
  const amount = parseNumber(row[col.amount]);
  if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  if (normalize(row[col.currency]) !== 'eur') throw new Error('seuls les relevés Mintos en euros sont pris en charge.');
  const detail = String(row[col.detail] ?? '');
  const found = movements(normalize(row[col.type]), units(amount), detail);
  if (!found) throw new Error(`type d’opération Mintos inconnu : « ${row[col.type]} ».`);
  const investment = detail.match(/^ISIN: [^)]*\)/)?.[0] ?? '';
  return found.map(([code, value]) => ({ date, code, investment, amount: value }));
}

/** `known` : les totaux par jour des imports précédents, pour pouvoir importer par périodes. */
export function readMintos(rows, known = []) {
  const col = columnsOf(rows);
  const lines = rows.slice(1).filter((r) => normalize(r[col.type])).flatMap((r) => linesOf(r, col));
  return fromLines(ORGANISME, lines, known, { unit: UNIT, keys: ['capital', 'interest', 'tax'] });
}
