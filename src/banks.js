// Prêts regroupés par banque et placements par organisme. Sans dépendance : le menu du serveur s’en sert aussi.

/** La banque d'un prêt : son organisme, quand il a été indiqué. */
export const NO_BANK = 'Banque non précisée';
export const bankOf = (loan) => loan.organisme || NO_BANK;

/** [[banque, éléments]] par ordre alphabétique, les prêts sans banque en dernier. « loan » retrouve le prêt d'un élément. */
export function byBank(items, loan = (item) => item) {
  const banks = new Map();
  for (const item of items) {
    const bank = bankOf(loan(item));
    if (!banks.has(bank)) banks.set(bank, []);
    banks.get(bank).push(item);
  }
  return [...banks].sort(([a], [b]) => (a === NO_BANK) - (b === NO_BANK) || a.localeCompare(b, 'fr'));
}

/** [[organisme, nombre de placements]] par ordre alphabétique. */
export function organismeCounts(placements) {
  const counts = new Map();
  for (const { organisme } of Object.values(placements)) counts.set(organisme, (counts.get(organisme) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a.localeCompare(b, 'fr'));
}
