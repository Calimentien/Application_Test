// Ce que tous les moteurs produisent : un « compte » par organisme, avec sa valeur, ses versements et son détail.

/** unit : nombre d'unités entières par euro (100 pour des centimes), pour additionner sans erreur d'arrondi. */
export function account(organisme, unit = 100, name = organisme) {
  const id = `${organisme}|${name}`;
  const base = { id, organisme, name };
  const euros = (n) => Math.round(n / (unit / 100)) / 100 || 0; // jamais « -0 »
  const values = [];
  const flows = [];
  const months = new Map();

  return {
    /** Pour un compte sans détail propre : la valeur et les versements seulement. */
    plain: () => ({ values, flows, skipped: 0 }),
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
        ...(lent !== undefined && { lent: euros(lent) }),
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

export const byDay = (operations) => operations.reduce((days, op) => days.set(op[0], [...(days.get(op[0]) ?? []), op]), new Map());

/**
 * Réunit les opérations déjà importées et celles du fichier, ce qui permet d'importer par périodes.
 * Pour une date présente des deux côtés, on garde la version la plus fournie.
 */
export function combine(known, added) {
  const days = byDay(known);
  const fresh = byDay(added);
  const range = (map) => [...map.keys()].sort();
  const [before, after] = [range(days), range(fresh)];
  if (before.length && (after[0] > before.at(-1) || after.at(-1) < before[0])) {
    throw new Error(`il manque une période : l’export doit reprendre une date déjà importée (du ${before[0]} au ${before.at(-1)}).`);
  }
  for (const [date, ops] of fresh) if (ops.length >= (days.get(date)?.length ?? 0)) days.set(date, ops);
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

export const incomplete = () => new Error('export incomplet : commencez par les opérations depuis l’ouverture du compte.');
