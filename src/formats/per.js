// PER BoursoBank, en deux fichiers : les opérations (les versements) et les positions à une date (la valeur).
import { normalize } from '../import.js';
import { parseDate, parseNumber } from '../parse.js';
import { account } from './compte.js';

const OPERATIONS = ['date', 'nature', 'compartiment', 'statut', 'montant'];
const POSITIONS = ['valeur', 'quantite', 'prix revient', 'cours', '+/- latentes', 'montant'];
// Frais, participations et arbitrages restent dans le contrat : la valeur en tient déjà compte.
const KINDS = {
  'versement initial': 'versement', versement: 'versement', 'frais de gestion': null,
  'participation aux benefices': null, 'arbitrage en entree': null, 'arbitrage en sortie': null,
};

const headersOf = (rows) => (rows[0] ?? []).map(normalize);
const has = (rows, columns) => columns.every((c) => headersOf(rows).includes(c));
export const isPerOperations = (rows) => has(rows, OPERATIONS);
export const isPerPositions = (rows) => has(rows, POSITIONS);

const compte = () => account('BoursoBank', 100, 'PER');
const column = (rows, name) => headersOf(rows).indexOf(name);
const cents = (value) => {
  const amount = parseNumber(value);
  if (amount === null) throw new Error('une ligne n’a pas de montant lisible.');
  return Math.round(amount * 100);
};

export function readPerOperations(rows) {
  const [date, nature, , statut, montant] = OPERATIONS.map((c) => column(rows, c));
  const per = compte();
  for (const r of rows.slice(1)) {
    if (normalize(r[statut]) !== 'valide' || !String(r[montant] ?? '').trim()) continue;
    const label = normalize(r[nature]);
    if (!Object.hasOwn(KINDS, label)) throw new Error(`type d’opération PER inconnu : « ${r[nature]} ».`);
    if (!KINDS[label]) continue;
    const day = parseDate(r[date]);
    if (!day) throw new Error('une ligne n’a pas de date lisible.');
    per.flow(day, KINDS[label], cents(r[montant]));
  }
  return per.plain();
}

/** La date de la valeur n'est pas dans le fichier : seul son nom d'origine la donne. */
export function dateInName(file) {
  const found = file.match(/per\D+(\d{2})-(\d{2})-(\d{4})/i);
  return found ? `${found[3]}-${found[2]}-${found[1]}` : '';
}

/** « date » : celle qu'on a demandée à l'utilisateur quand le fichier a été renommé. */
export function readPerPositions(rows, known, file = '', date = dateInName(file)) {
  if (!date) throw new Error('la date des positions PER est nécessaire.');
  const total = column(rows, 'montant');
  const lines = rows.slice(1).filter((r) => String(r[0] ?? '').trim());
  const per = compte();
  if (lines.length) per.value(date, lines.reduce((sum, r) => sum + cents(r[total]), 0));
  return per.plain();
}
