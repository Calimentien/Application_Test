// Export de Nectaro : un classeur avec le relevé de compte (une ligne par opération) et le portefeuille.
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, incomplete } from './compte.js';

const ORGANISME = 'Nectaro';
const STATEMENT = ['date', 'type', 'libelle', 'montant'];
const PORTFOLIO = ['code isin', 'solde de cloture'];
// V : dépôt, R : retrait, I : investissement, C : capital récupéré, T : intérêts, X : impôt retenu, B : prime nette.
const CODES = {
  deposit: 'V', withdrawal: 'R', investment: 'I', principal: 'C', interest: 'T', taxation: 'X',
  reward: 'B', reward_taxation: 'B', correction_in: 'B',
};
// Les montants ont jusqu'à cinq décimales et plus : on les additionne en entiers.
const UNIT = 1e8;

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
const sheetWith = (sheets, columns) => sheets.find((s) => columns.every((c) => headersOf(s.data).includes(c)))?.data;
export const isNectaro = (sheets) => Boolean(sheetWith(sheets, STATEMENT) && sheetWith(sheets, PORTFOLIO));

function operationsOf(rows) {
  const col = STATEMENT.map((c) => headersOf(rows).indexOf(c));
  return rows.slice(1).filter((r) => normalize(r[col[1]])).map((r) => {
    const code = CODES[normalize(r[col[1]])];
    if (!code) throw new Error(`type d’opération Nectaro inconnu : « ${r[col[1]]} ».`);
    const date = parseDate(r[col[0]]);
    const amount = parseNumber(r[col[3]]);
    if (!date || amount === null) throw new Error('une ligne n’a pas de date ou de montant lisible.');
    return [date, code, '', Math.round(amount * UNIT)];
  });
}

/** Les ordres encore en cours ont un solde de clôture ; les autres sont remboursés. */
function loanCounts(rows) {
  const [isin, left] = PORTFOLIO.map((c) => headersOf(rows).indexOf(c));
  const loans = rows.slice(1).filter((r) => normalize(r[isin]));
  const openLoans = loans.filter((r) => parseNumber(r[left]) > 0).length;
  return { openLoans, closedLoans: loans.length - openLoans };
}

/** `known` : les opérations des imports précédents, pour pouvoir importer par périodes. */
export function readNectaro(sheets, known = []) {
  const added = operationsOf(sheetWith(sheets, STATEMENT));
  if (!added.length) return { values: [], flows: [], skipped: 0 };
  const days = combine(known, added);
  if (!days[0][1].some(([, code]) => code === 'V')) throw incomplete();

  const compte = account(ORGANISME, UNIT);
  let cash = 0;
  let lent = 0;
  let bonus = 0;
  const actions = {
    V: (date, amount) => compte.flow(date, 'versement', amount),
    R: (date, amount) => compte.flow(date, 'retrait', amount),
    I: (date, amount) => { lent -= amount; compte.month(date, { capital: 0 }); },
    C: (date, amount) => { lent -= amount; compte.month(date, { capital: amount }); },
    T: (date, amount) => compte.month(date, { interest: amount }),
    X: (date, amount) => compte.month(date, { tax: -amount }),
    B: (date, amount) => { bonus += amount; },
  };
  for (const [date, operations] of days) {
    for (const [, code, , amount] of operations) {
      cash += amount;
      actions[code](date, amount);
    }
    // Un solde négatif en fin de journée trahit un historique troué ; marge d'un euro pour les arrondis.
    if (cash < -UNIT || lent < -UNIT) throw incomplete();
    compte.value(date, cash + lent);
  }
  return compte.result({
    lent, cash, bonus, ...loanCounts(sheetWith(sheets, PORTFOLIO)),
    keys: ['capital', 'interest', 'tax'], operations: days.flatMap(([, operations]) => operations),
  });
}
