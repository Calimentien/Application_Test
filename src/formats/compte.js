// Ce que tous les moteurs produisent : un « compte » par organisme, avec sa valeur, ses versements et son détail.

/** unit : nombre d'unités entières par euro (100 pour des centimes), pour additionner sans erreur d'arrondi. */
export function account(organisme, unit = 100) {
  const id = `${organisme}|${organisme}`;
  const base = { id, organisme, name: organisme };
  const euros = (n) => Math.round(n / (unit / 100)) / 100 || 0; // jamais « -0 »
  const values = [];
  const flows = [];
  const months = new Map();

  return {
    value(date, amount) { values.push({ ...base, date, value: euros(amount) }); },
    flow(date, kind, amount) { flows.push({ ...base, date, kind, amount: euros(Math.abs(amount)) }); },
    /** Ajoute au mois de cette date : { capital, interest, tax }. */
    month(date, amounts) {
      const month = date.slice(0, 7);
      const m = months.get(month) ?? { month };
      for (const [key, amount] of Object.entries(amounts)) m[key] = (m[key] ?? 0) + amount;
      months.set(month, m);
    },
    /** Totaux et mois en euros ; lent, cash et bonus sont en unités, le reste est recopié tel quel. */
    result({ lent, cash, bonus = 0, keys = ['capital', 'interest'], ...rest }) {
      const list = [...months.values()];
      const total = (key) => euros(list.reduce((s, m) => s + (m[key] ?? 0), 0));
      const details = {
        date: values.at(-1)?.date ?? '',
        lent: euros(lent),
        ...(cash !== undefined && { cash: euros(cash) }),
        ...rest,
        ...Object.fromEntries(keys.map((key) => [key, total(key)])),
        bonus: euros(bonus),
        months: list.map((m) => ({ month: m.month, ...Object.fromEntries(keys.map((key) => [key, euros(m[key] ?? 0)])) })),
      };
      return { values, flows, skipped: 0, details: { [id]: details } };
    },
  };
}
