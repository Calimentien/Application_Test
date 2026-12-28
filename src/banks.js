// Prêts regroupés par banque et placements par organisme. Le menu du serveur s’en sert aussi.
import { groupBy } from './lists.js';

/** La banque d'un prêt : son organisme, quand il a été indiqué. */
export const NO_BANK = 'Banque non précisée';
export const bankOf = (loan) => loan.organisme || NO_BANK;

/** [[banque, éléments]] par ordre alphabétique, les prêts sans banque en dernier. « loan » retrouve le prêt d'un élément. */
export const byBank = (items, loan = (item) => item) => [...groupBy(items, (item) => bankOf(loan(item)))]
  .sort(([a], [b]) => (a === NO_BANK) - (b === NO_BANK) || a.localeCompare(b, 'fr'));

/** [[organisme, éléments]] par ordre alphabétique. « placement » retrouve le placement d'un élément. */
export const byOrganisme = (items, placement = (item) => item) => [...groupBy(items, (item) => placement(item).organisme)]
  .sort(([a], [b]) => a.localeCompare(b, 'fr'));

/** [[organisme, nombre de placements]] par ordre alphabétique. */
export const organismeCounts = (placements) => byOrganisme(Object.values(placements)).map(([name, own]) => [name, own.length]);
export const organismesOf = (state) => organismeCounts(state.placements).map(([name]) => name);
