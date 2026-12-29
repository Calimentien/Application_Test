// Relevé de compte Afranga (une ligne par opération) : les intérêts y sont bruts, avec la retenue à la source.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

const ORGANISME = 'Afranga';
const COLUMNS = {
  date: 'date', transaction: 'id de transaction', loan: 'id du pret', detail: 'details',
  gross: 'montant brut', withheld: 'retenue a la source', net: 'montant net',
};
// Le début du libellé donne l'opération ; les codes sont ceux de « replay » (compte.js).
const CODES = [
  ['fonds deposes', 'V'], ['fonds retires', 'R'], ['investissements dans', 'I'], ['principal recu', 'C'], ['interets recus', 'T'], ['bonus', 'B'],
];
const UNIT = 100;

const columnsOf = (rows) => {
  const headers = (rows[0] ?? []).map(normalize);
  return Object.fromEntries(Object.entries(COLUMNS).map(([key, label]) => [key, headers.indexOf(label)]));
};
export const isAfranga = (rows) => Object.values(columnsOf(rows)).every((i) => i >= 0);

const cents = (cell) => {
  const amount = parseNumber(cell);
  return amount === null ? null : Math.round(amount * UNIT);
};

/** Une ligne d'intérêts donne le montant brut puis la retenue : les liquidités reçoivent le net. */
function operationsOf(rows) {
  const col = columnsOf(rows);
  return rows.slice(1).filter((r) => normalize(r[col.detail])).flatMap((r) => {
    const label = normalize(r[col.detail]);
    const code = CODES.find(([start]) => label.startsWith(start))?.[1];
    if (!code) throw new Error(`type d’opération Afranga inconnu : « ${r[col.detail]} ».`);
    const date = parseDate(r[col.date]);
    const net = cents(r[col.net]);
    if (!date || net === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
    const loan = String(r[col.loan] ?? '').trim();
    const gross = code === 'T' ? cents(r[col.gross]) ?? net : net;
    return [[date, code, loan, gross], ...(gross === net ? [] : [[date, 'X', loan, net - gross]])];
  });
}

/** `known` : les opérations des imports précédents, pour pouvoir importer par périodes. */
export function readAfranga(rows, known = []) {
  const added = operationsOf(rows);
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);

  const compte = account(ORGANISME, UNIT);
  const { cash, lent, bonus, loans } = replay(compte, days, UNIT);
  const left = [...loans.values()];
  return compte.result({
    lent, cash, bonus, openLoans: left.filter((v) => v > 0).length, closedLoans: left.filter((v) => v <= 0).length,
    keys: ['capital', 'interest', 'tax'], operations: days.flatMap(([, operations]) => operations),
  });
}
