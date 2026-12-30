// PER BoursoBank, en deux fichiers : les opérations (les versements) et les positions à une date (la valeur).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account } from './compte.js';
import { table } from './releve.js';

const OPERATIONS = { date: 'Date', type: 'Nature', part: 'Compartiment', status: 'Statut', amount: 'Montant' };
const POSITIONS = { name: 'Valeur', quantity: 'Quantité', cost: 'Prix revient', price: 'Cours', gain: '+/- latentes', amount: 'Montant' };
// Frais, participations et arbitrages restent dans le contrat : la valeur en tient déjà compte.
const PAYMENTS = ['versement initial', 'versement'];
const INSIDE = ['frais de gestion', 'participation aux benefices', 'arbitrage en entree', 'arbitrage en sortie'];

const compte = () => account('BoursoBank', 100, 'PER');
const isFilled = (cell) => String(cell ?? '').trim() !== '';
const cents = (value) => {
  const amount = parseNumber(value);
  if (amount === null) throw new Error('une ligne n’a pas de montant lisible.');
  return Math.round(amount * 100);
};

function readOperations(rows) {
  const per = compte();
  for (const { type, date, status, amount } of table(rows, OPERATIONS)) {
    const label = normalize(type);
    if (normalize(status) !== 'valide' || !isFilled(amount) || INSIDE.includes(label)) continue;
    if (!PAYMENTS.includes(label)) throw new Error(`type d’opération PER inconnu : « ${type} ».`);
    const day = parseDate(date);
    if (!day) throw new Error('une ligne n’a pas de date lisible.');
    per.flow(day, 'versement', cents(amount));
  }
  return per.plain();
}

/** La date de la valeur n'est pas dans le fichier : seul son nom d'origine la donne. */
function dateInName(file) {
  const found = file.match(/per\D+(\d{2})-(\d{2})-(\d{4})/i);
  return found ? `${found[3]}-${found[2]}-${found[1]}` : '';
}

/** date : celle qu'on a demandée à l'utilisateur quand le fichier a été renommé. */
function readPositions(rows, known, file = '', date = dateInName(file)) {
  if (!date) throw new Error('la date des positions PER est nécessaire.');
  const lines = table(rows, POSITIONS).filter((r) => isFilled(r.name));
  const per = compte();
  if (lines.length) per.value(date, lines.reduce((sum, r) => sum + cents(r.amount), 0));
  return per.plain();
}

const PER = { organisme: 'BoursoBank', category: 'Assurance-vie / PER', pair: 'PER', excelOnly: true };
export const perOperations = { ...PER, part: 'le fichier des opérations (Excel)', matches: (rows) => Boolean(table(rows, OPERATIONS)), read: readOperations };
export const perPositions = {
  ...PER, part: 'l’export des positions (Excel)', matches: (rows) => Boolean(table(rows, POSITIONS)), read: readPositions, needsDate: (file) => !dateInName(file),
};
