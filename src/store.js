// État de l'application et fusion des imports (sans doublons).

export const emptyState = () => ({ version: 1, placements: {}, values: [], flows: [], profiles: {}, imports: [] });

const flowKey = (f) => `${f.id}|${f.date}|${f.kind}|${f.amount.toFixed(2)}`;

/** Fusionne un import. Les exports qui se chevauchent ne créent pas de doublons. */
export function merge(state, { values, flows, details = {} }, category) {
  const next = structuredClone(state);
  let added = 0;
  let updated = 0;

  for (const r of [...values, ...flows]) {
    next.placements[r.id] ??= { id: r.id, organisme: r.organisme, name: r.name, category };
  }

  // Détail propre à un organisme : on garde celui de l'export le plus récent.
  for (const [id, detail] of Object.entries(details)) {
    const placement = next.placements[id];
    if (placement && !(placement.details?.date > detail.date)) placement.details = detail;
  }

  const byDate = new Map(next.values.map((v) => [`${v.id}|${v.date}`, v]));
  for (const { id, date, value } of values) {
    const existing = byDate.get(`${id}|${date}`);
    if (!existing) { byDate.set(`${id}|${date}`, { id, date, value }); added++; }
    else if (existing.value !== value) { existing.value = value; updated++; }
  }
  next.values = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Deux opérations identiques dans un même fichier sont légitimes : on compare les nombres d'occurrences.
  const known = new Map();
  for (const f of next.flows) known.set(flowKey(f), (known.get(flowKey(f)) ?? 0) + 1);
  for (const { id, date, kind, amount } of flows) {
    const key = flowKey({ id, date, kind, amount });
    if (known.get(key) > 0) known.set(key, known.get(key) - 1);
    else { next.flows.push({ id, date, kind, amount }); added++; }
  }
  next.flows.sort((a, b) => a.date.localeCompare(b.date));

  return { state: next, added, updated };
}

export function removePlacement(state, id) {
  const next = structuredClone(state);
  delete next.placements[id];
  next.values = next.values.filter((v) => v.id !== id);
  next.flows = next.flows.filter((f) => f.id !== id);
  return next;
}

export function isValidState(s) {
  return !!s && s.version === 1 && typeof s.placements === 'object' && Array.isArray(s.values)
    && Array.isArray(s.flows) && typeof s.profiles === 'object';
}
