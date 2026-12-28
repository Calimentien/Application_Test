// Prêts regroupés par banque et placements par organisme. Le menu du serveur s’en sert aussi.
import { groupBy } from './lists.js';

/** La banque d'un prêt : son organisme, quand il a été indiqué. */
export const NO_BANK = 'Banque non précisée';
export const bankOf = (loan) => loan.organisme || NO_BANK;

/** [[banque, éléments]] par ordre alphabétique, les prêts sans banque en dernier. « loan » retrouve le prêt d'un élément. */
export const byBank = (items, loan = (item) => item) => [...groupBy(items, (item) => bankOf(loan(item)))]
  .sort(([a], [b]) => (a === NO_BANK) - (b === NO_BANK) || a.localeCompare(b, 'fr'));

/**
 * Sous quel organisme ranger un placement : sa banque quand elle a été indiquée, sinon celui de ses données.
 * « organisme » reste celui qui a fourni les fichiers : un livret ou un PER peut changer de banque sans changer d'identité.
 */
export const holderOf = (placement) => placement?.banque || placement?.organisme;

/** Le nom affiché d'un placement ou d'un prêt : celui qu'on lui a donné, sinon celui de ses fichiers (« name »). */
export const nameOf = (item) => item.libelle || item.name;

/** La clé d'un prêt désigné par le nom de ses fichiers ou par son nom affiché ; sinon ce nom, pour un nouveau prêt. */
export const loanKey = (loans = {}, name) => (Object.hasOwn(loans, name) ? name
  : Object.keys(loans).find((key) => nameOf(loans[key]) === name) ?? name);

/** Les placements qu'une banque peut détenir : on peut en choisir la banque. */
const BANKABLE = ['Livrets', 'Assurance-vie / PER', 'PEA / compte-titres'];
export const bankable = (placement) => BANKABLE.includes(placement.category) || Boolean(placement.banque);

/** Les banques déjà connues (prêts et placements bancaires), proposées à la saisie. */
export const knownBanks = (state) => [...new Set([
  ...Object.values(state.loans ?? {}).map((loan) => loan.organisme),
  ...Object.values(state.placements).filter(bankable).map(holderOf),
].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));

/** [[organisme, éléments]] par ordre alphabétique. « placement » retrouve le placement d'un élément. */
export const byOrganisme = (items, placement = (item) => item) => [...groupBy(items, (item) => holderOf(placement(item)))]
  .sort(([a], [b]) => a.localeCompare(b, 'fr'));

/** [[organisme, nombre de placements]] par ordre alphabétique. */
export const organismeCounts = (placements) => byOrganisme(Object.values(placements)).map(([name, own]) => [name, own.length]);
export const organismesOf = (state) => organismeCounts(state.placements).map(([name]) => name);
