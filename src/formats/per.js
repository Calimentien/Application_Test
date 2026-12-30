// PER et assurance vie BoursoBank : chaque contrat a deux fichiers, les opérations (les versements) et les positions (la valeur).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account } from './compte.js';
import { table } from './releve.js';

const OPERATIONS = { date: 'Date', type: 'Nature', status: 'Statut', amount: 'Montant' };
const POSITIONS = { name: 'Valeur', quantity: 'Quantité', cost: 'Prix revient', price: 'Cours', gain: '+/- latentes', amount: 'Montant' };
// Frais, participations et arbitrages restent dans le contrat : la valeur en tient déjà compte.
const PAYMENTS = ['versement initial', 'versement', 'versement programme'];
const INSIDE = ['frais de gestion', 'participation aux benefices', 'arbitrage en entree', 'arbitrage en sortie', 'distribution de dividendes'];

const isFilled = (cell) => String(cell ?? '').trim() !== '';
const cents = (value) => {
  const amount = parseNumber(value);
  if (amount === null) throw new Error('une ligne n’a pas de montant lisible.');
  return Math.round(amount * 100);
};

const readOperations = (name) => (rows) => {
  const contract = account('BoursoBank', 100, name);
  for (const { type, date, status, amount } of table(rows, OPERATIONS)) {
    const label = normalize(type);
    if (!/^validee?$/.test(normalize(status)) || !isFilled(amount) || INSIDE.includes(label)) continue;
    if (!PAYMENTS.includes(label)) throw new Error(`type d’opération ${name} inconnu : « ${type} ».`);
    const day = parseDate(date);
    if (!day) throw new Error('une ligne n’a pas de date lisible.');
    contract.flow(day, 'versement', cents(amount));
  }
  return contract.plain();
};

/** La date de la valeur n'est pas dans le fichier du PER : seul son nom d'origine la donne. */
function dateInName(file) {
  const found = file.match(/per\D+(\d{2})-(\d{2})-(\d{4})/i);
  return found ? `${found[3]}-${found[2]}-${found[1]}` : '';
}

/** La date la plus récente écrite dans les lignes : les fonds ne sont pas tous évalués le même jour. */
const dateInLines = (lines) => lines.map((r) => parseDate(r.day)).filter(Boolean).sort().at(-1);

/** date : celle qu'on a demandée à l'utilisateur quand le fichier a été renommé. */
const readPositions = (name, columns) => (rows, known, file = '', date = dateInName(file)) => {
  const lines = table(rows, columns).filter((r) => isFilled(r.name));
  const day = columns.day ? dateInLines(lines) : date;
  if (!day) throw new Error(`la date des positions ${name} est nécessaire.`);
  const contract = account('BoursoBank', 100, name);
  if (lines.length) contract.value(day, lines.reduce((sum, r) => sum + cents(r.amount), 0));
  return contract.plain();
};

const has = (rows, columns) => Boolean(table(rows, columns));
const BASE = { organisme: 'BoursoBank', category: 'Assurance-vie / PER' };

const PER = { ...BASE, pair: 'PER', excelOnly: true };
const COMPARTMENT = { ...OPERATIONS, part: 'Compartiment' };
export const perOperations = { ...PER, part: 'le fichier des opérations (Excel)', matches: (rows) => has(rows, COMPARTMENT), read: readOperations('PER') };

// Les positions de l'assurance vie ont une colonne de plus : la date de la valeur.
const DATED = { ...POSITIONS, day: 'Date de valeur' };
export const perPositions = {
  ...PER, part: 'l’export des positions (Excel)', matches: (rows) => has(rows, POSITIONS) && !has(rows, DATED),
  read: readPositions('PER', POSITIONS), needsDate: (file) => !dateInName(file),
};

const LIFE_NAME = 'Assurance vie';
const LIFE = { ...BASE, pair: 'contrat d’assurance vie' };
export const lifeOperations = {
  ...LIFE, part: 'le fichier des mouvements', matches: (rows) => has(rows, { ...OPERATIONS, document: 'Document' }) && !has(rows, COMPARTMENT),
  read: readOperations(LIFE_NAME),
};
export const lifePositions = { ...LIFE, part: 'l’export des positions', matches: (rows) => has(rows, DATED), read: readPositions(LIFE_NAME, DATED) };
