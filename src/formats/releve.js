// Le moteur commun aux relevés d'une ligne par opération : chaque organisme n'a plus qu'à décrire son export.
import { normalize } from '../import.js';
import { groupBy } from '../lists.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, replay } from './compte.js';

const HEADER_ROWS = 20; // les titres peuvent suivre un résumé ou une note
const titleOf = (cell) => normalize(cell).replace(/ \(.*\)$/, ''); // « Montant (€) » se lit « montant »

/** Les lignes d'un tableau, lues par titre de colonne : [{clé: cellule}]. columns : {clé: titre} ; null si un titre manque. */
export function table(rows, columns) {
  const wanted = Object.entries(columns).map(([key, title]) => [key, titleOf(title)]);
  for (let head = 0; head < Math.min(rows.length, HEADER_ROWS); head++) {
    const titles = rows[head].map(titleOf);
    const found = wanted.map(([key, title]) => [key, titles.indexOf(title)]);
    if (found.every(([, i]) => i >= 0)) return rows.slice(head + 1).map((r) => Object.fromEntries(found.map(([key, i]) => [key, r[i]])));
  }
  return null;
}

export const unknown = (organisme, text) => new Error(`type d’opération ${organisme} inconnu : « ${text} ».`);

/** Le montant d'une cellule en unités entières, 0 si elle est vide. */
export const unitsOf = (cell, unit = 100) => Math.round((parseNumber(cell) ?? 0) * unit);

/** Une ligne du relevé → ses opérations [date, code, prêt, montant] (codes de « replay », compte.js). */
function operationsOf({ organisme, unit, codes, moves }, cells, previous) {
  const type = normalize(cells.type);
  const found = moves ? moves({ ...cells, type }, unitsOf(cells.amount, unit), previous) : codes[type] !== undefined && [[codes[type], unitsOf(cells.amount, unit)]];
  if (!found) throw unknown(organisme, cells.type);
  const date = parseDate(cells.date);
  if (!date || parseNumber(cells.amount) === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  if (cells.currency !== undefined && normalize(cells.currency) !== 'eur') throw new Error(`devise non prise en charge : « ${cells.currency} » (euros seulement).`);
  return found.filter(([code, amount]) => code && amount)
    .map(([code, amount, loan = cells.loan]) => [date, code, 'ICP'.includes(code) ? String(loan ?? '').trim() : '', amount]);
}

/**
 * Un total par jour et par code : le détail pèserait des centaines de kilo-octets. « detailed » garde en plus chaque prêt,
 * et chaque versement ou retrait tel quel. Changer ce réglage pour un organisme déjà importé compterait ses versements deux fois.
 */
function totals(operations, detailed) {
  let single = 0; // une clé propre à chaque versement
  const keyOf = ([date, code, loan]) => (detailed && 'VR'.includes(code) ? single++ : `${date}|${code}|${detailed ? loan : ''}`);
  return [...groupBy(operations, keyOf).values()]
    .map((list) => [list[0][0], list[0][1], detailed ? list[0][2] : '', list.reduce((sum, o) => sum + o[3], 0)]);
}

/** Reste dû par prêt, ou null si le fichier ne contient pas l'achat de chaque prêt remboursé. */
function dueByLoan(operations) {
  const due = new Map();
  const add = ([, , loan, amount]) => due.set(loan, (due.get(loan) ?? 0) - amount);
  operations.filter(([, code]) => code === 'I').forEach(add);
  const repaid = operations.filter(([, code]) => code === 'C');
  if (repaid.some(([, , loan]) => !due.has(loan))) return null;
  repaid.forEach(add);
  return due;
}

function loanCounts(due, unit) {
  if (!due) return {};
  const openLoans = [...due.values()].filter((left) => left >= unit / 200).length; // moins d'un demi-centime : un reste d'arrondi
  return { openLoans, closedLoans: due.size - openLoans };
}

/**
 * Le format d'un organisme, prêt pour le registre (index.js). Obligatoires : organisme, category, taxes et
 * columns : {date, type, amount, et au besoin loan, currency…: titre de la colonne}.
 * codes : {type d'opération: code} ; '' pour une ligne sans effet.
 * moves(cellules, montant, cellules de la ligne précédente) → [[code, montant, prêt?]] quand un code par type ne suffit pas.
 * unit : unités par euro (100 pour des centimes, 1e8 pour des montants à nombreuses décimales).
 * keys : ce qui est totalisé par mois ; sans « capital », c'est un compte d'épargne, sans prêts.
 * detailed : garder chaque prêt et chaque versement (voir totals) ; les prêts sont alors comptés même après des imports par périodes.
 * accepts(lignes, fichier) : une condition de plus que les titres ; lines(lignes), adjust(opérations) : retouches ;
 * extra(fichier) : à ajouter au détail.
 */
export function releve(format) {
  const { columns, workbook, unit = 100, keys = ['capital', 'interest'], detailed = false,
    accepts = () => true, lines = (list) => list, adjust = (list) => list, extra = () => ({}) } = format;
  const rowsOf = (input) => {
    for (const rows of workbook ? input.map((s) => s.data) : [input]) {
      const found = table(rows, columns);
      if (found) return found.filter((cells) => normalize(cells.type));
    }
    return null;
  };
  return {
    ...format,
    matches(input) {
      const found = rowsOf(input);
      return Boolean(found && accepts(found, input));
    },
    /** known : les opérations des imports précédents (details.operations), pour pouvoir importer par périodes. */
    read(input, known = []) {
      const cells = lines(rowsOf(input));
      const operations = adjust(cells.flatMap((c, i) => operationsOf({ ...format, unit }, c, cells[i - 1])));
      if (!operations.length) return { values: [], flows: [], skipped: 0 };
      const days = combine(totals(known, detailed), totals(operations, detailed));

      const compte = account(format.organisme, unit);
      const { cash, lent, bonus, loans } = replay(compte, days, unit);
      return compte.result({
        cash, bonus, keys, ...(keys.includes('capital') && { lent, ...loanCounts(detailed ? loans : dueByLoan(operations), unit) }),
        ...extra(input), operations: days.flatMap(([, list]) => list),
      });
    },
  };
}
