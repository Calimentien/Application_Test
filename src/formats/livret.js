// Export d'un compte d'épargne BoursoBank : une ligne par opération, avec deux colonnes « Solde »
// (le montant de l'opération, puis le solde du compte).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account, combine, incomplete } from './compte.js';
import { table } from './releve.js';

const ORGANISME = 'BoursoBank';
const COLUMNS = {
  booked: 'Date Opération', date: 'Date Valeur', label: 'Libellé', amount: 'Solde', number: 'Numéro Compte', account: 'Libellé Compte', balance: 'Solde final',
};

// Les titres de l'export, pour un fichier retouché où ils manquent.
const TITLES = ['Date Opération', 'Date Valeur', 'Libellé', 'Libellé Suggéré', 'Catégorie', 'Catégorie Parente', 'Solde', 'Commentaire',
  'Numéro Compte', 'Libellé Compte', 'Solde', 'Pointage'];

/** Vrai si la première ligne est déjà une opération, reconnue à ses deux dates, ses deux montants et son pointage. */
function isUntitled([first = []]) {
  return first.length === TITLES.length && Boolean(parseDate(first[0]) && parseDate(first[1]))
    && parseNumber(first[6]) !== null && parseNumber(first[10]) !== null && ['oui', 'non'].includes(normalize(first[11]));
}

/** Le fichier avec ses titres : la ligne entière peut manquer, ou le premier titre avoir été remplacé. */
function withTitles(rows) {
  if (isUntitled(rows)) return [TITLES, ...rows];
  const [first = [], ...lines] = rows;
  const altered = first.length === TITLES.length && TITLES.slice(1).every((title, i) => normalize(title) === normalize(first[i + 1]));
  return altered ? [TITLES, ...lines] : rows;
}

/** Les lignes du fichier ; la seconde colonne « Solde » est renommée pour la distinguer de la première. */
function linesOf(input) {
  const rows = withTitles(input);
  const titles = (rows[0] ?? []).map(normalize);
  const last = titles.lastIndexOf('solde');
  if (titles.indexOf('solde') === last) return null;
  return table([titles.with(last, 'solde final'), ...rows.slice(1)], COLUMNS)
    ?.filter((r) => Object.values(r).some((cell) => String(cell ?? '').trim())) ?? null;
}

/** Le nom du compte écrit dans le fichier. Le numéro de compte n'est pas conservé. */
function nameIn(rows) {
  const names = [...new Set(linesOf(rows).map((r) => String(r.account ?? '').trim()))];
  if (names.length > 1) throw new Error('plusieurs comptes dans ce fichier : exportez un compte à la fois.');
  return names[0] || ORGANISME;
}

const INTEREST = /inter\.|\binterets?\b/;
const TAX = /\bprelevements? (sociaux|fiscaux)\b/;

/** Une ligne, montants en centimes : { booked, date, amount, balance, code } (V : versement, R : retrait, T : intérêts, X : impôt retenu). */
function lineOf(r) {
  const [booked, date] = [r.booked, r.date].map(parseDate);
  const [amount, balance] = [r.amount, r.balance].map(parseNumber);
  if ([booked, date, amount, balance].includes(null)) throw new Error('une ligne n’a pas de date ou de montant lisible.');
  const label = normalize(r.label);
  const code = TAX.test(label) ? 'X' : INTEREST.test(label) ? 'T' : amount < 0 ? 'R' : 'V';
  return { booked, date, code, amount: Math.round(amount * 100), balance: Math.round(balance * 100) };
}

/** Le solde qui précédait les opérations du fichier. */
function openingOf(lines) {
  // Le solde d'une ligne compte les opérations enregistrées jusqu'à sa date de valeur.
  const anchor = lines.find((l) => l.booked === l.date) ?? lines[0];
  return anchor.balance - lines.filter((l) => l.booked <= anchor.date).reduce((s, l) => s + l.amount, 0);
}

/** known : les opérations des imports précédents (details.operations). */
function read(rows, known = []) {
  const lines = linesOf(rows).map(lineOf).sort((a, b) => a.booked.localeCompare(b.booked));
  if (!lines.length) return { values: [], flows: [], skipped: 0 };
  if (openingOf(lines) !== 0 && !known.length) throw incomplete();
  const days = combine(known, lines.map((l) => [l.date, l.code, '', l.amount]));

  const compte = account(ORGANISME, 100, nameIn(rows));
  const book = {
    T: (date, cents) => compte.month(date, { interest: cents }),
    X: (date, cents) => compte.month(date, { tax: -cents }),
    V: (date, cents) => compte.flow(date, 'versement', cents),
    R: (date, cents) => compte.flow(date, 'retrait', cents),
  };
  const ends = [days[0][0], days.at(-1)[0]];
  let cash = 0;
  for (const [date, ops] of days) {
    for (const [, code, , cents] of ops) { cash += cents; book[code](date, cents); }
    // Les intérêts s'acquièrent toute l'année mais sont versés le 31/12 : un relevé à chaque opération les
    // concentrerait sur la fin de l'année. On ne relève que l'ouverture, les intérêts et la dernière date.
    if (ends.includes(date) || ops.some(([, code]) => code === 'T')) compte.value(date, cash);
  }
  // rewrites : chaque import recalcule tous les relevés, merge() retire donc les précédents.
  const operations = days.flatMap(([, ops]) => ops);
  const taxed = operations.some(([, code]) => code === 'X');
  return compte.result({ keys: taxed ? ['interest', 'tax'] : ['interest'], rewrites: 1, operations });
}

/** Livrets réglementés exonérés, impôt retenu dans l'export du Bourso+, PER et assurance vie imposés à la sortie ; pour les autres comptes de la banque, on ne présume rien. */
const taxes = (name) => {
  if (['PER', 'Assurance vie'].includes(name)) return 'brut';
  return /livret a\b|livret jeune|\bldds?\b|\blep\b|bourso ?\+/i.test(name) ? 'net' : '';
};

export const livret = { organisme: ORGANISME, category: 'Livrets', taxes, name: nameIn, matches: (rows) => Boolean(linesOf(rows)), read };
