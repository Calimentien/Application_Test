// Outils de listes et de mémorisation, sans dépendance : utilisés par l'application et le serveur.

/** Map : clé → éléments, dans l'ordre d'arrivée. */
export function groupBy(items, keyOf) {
  const groups = new Map();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** Position du dernier point daté au plus tard de « date », ou -1. points : triés par date. */
export function lastIndexAt(points, date) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (points[middle].date <= date) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/**
 * Garde le résultat d'un calcul fait sur un objet qui ne change plus (l'état de l'application : chaque modification
 * en crée un nouveau). Le résultat est oublié avec l'objet : la mémoire ne grossit pas.
 */
export function memo(compute) {
  const results = new WeakMap();
  return (source) => {
    if (!results.has(source)) results.set(source, compute(source));
    return results.get(source);
  };
}
