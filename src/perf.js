// Calculs de performance : gain, taux de rendement, indice base 100 et valeur totale.
import { days } from './dates.js';
import { groupBy, memo } from './lists.js';

/** Argent qui entre (+) ou sort (−) du placement. Les revenus sortent, mais comptent comme un gain. */
export const capital = (f) => (f.kind === 'versement' ? f.amount : f.kind === 'retrait' ? -f.amount : 0);
export const income = (f) => (f.kind === 'revenu' ? f.amount : 0);

const PRECISION = 1e-13;

/** Taux de rendement interne annualisé. cashflows : [{date, amount}], amount < 0 = argent investi. */
export function xirr(cashflows) {
  if (!cashflows.some((c) => c.amount > 0) || !cashflows.some((c) => c.amount < 0)) return null;
  const t0 = cashflows.reduce((m, c) => (c.date < m ? c.date : m), cashflows[0].date);
  const items = cashflows.map((c) => [days(t0, c.date) / 365, c.amount]);
  if (items.every(([t]) => t === 0)) return null;
  const npv = (rate) => items.reduce((sum, [t, a]) => sum + a / (1 + rate) ** t, 0);
  let low = -0.9999;
  let high = 10;
  const side = npv(low); // garde le même signe pendant toute la recherche
  if (side * npv(high) > 0) return null;
  while (high - low > PRECISION) {
    const mid = (low + high) / 2;
    if (mid === low || mid === high) break;
    if (side * npv(mid) <= 0) high = mid;
    else low = mid;
  }
  return (low + high) / 2;
}

/**
 * L'historique est « complet » si les versements remontent à l'ouverture. Sinon la première
 * valeur connue sert de point de départ. Réglable par placement.
 */
export function isComplete(placement, values, flows) {
  if (typeof placement.complete === 'boolean') return placement.complete;
  return flows.length > 0 && values.length > 0 && flows[0].date <= values[0].date && flows[0].kind === 'versement';
}

/** values et flows : ceux d'un seul placement, triés par date. */
export function analyse(placement, values, flows) {
  if (!values.length) return { placement, value: null, flows };
  const complete = isComplete(placement, values, flows);
  const first = values[0];
  const last = values.at(-1);
  // L'argent de départ : rien si tout est connu depuis l'ouverture, sinon la première valeur.
  const base = complete ? 0 : first.value;
  const start = complete && flows[0]?.date < first.date ? flows[0].date : first.date;

  const counted = flows.filter((f) => f.date <= last.date && (complete || f.date > first.date));
  const invested = base + counted.reduce((s, f) => s + capital(f), 0);
  const revenue = counted.reduce((s, f) => s + income(f), 0);
  const known = complete || counted.length > 0 || values.length > 1;
  const cash = known ? [
    ...(complete ? [] : [{ date: first.date, amount: -base }]),
    ...counted.map((f) => ({ date: f.date, amount: income(f) - capital(f) })),
    { date: last.date, amount: last.value },
  ] : [];
  const duration = days(start, last.date);

  return {
    placement, complete, start, date: last.date, duration,
    value: last.value, invested, revenue, gain: known ? last.value + revenue - invested : null,
    // Annualiser une durée très courte donne des chiffres trompeurs.
    rate: known && duration >= 90 ? xirr(cash) : null,
    cash,
    pending: flows.filter((f) => f.date > last.date).length,
    values, flows,
    index: indexSeries(complete, values, flows),
  };
}

/** Indice base 100 : évolution hors effet des versements et retraits (Dietz modifié chaîné). Un seul passage. */
export function indexSeries(complete, values, flows) {
  if (!values.length) return [];
  const opening = complete && flows[0]?.date < values[0].date;
  let previous = opening ? { date: flows[0].date, value: 0 } : values[0];
  let next = opening ? 0 : flows.filter((f) => f.date <= previous.date).length; // premier mouvement non compté
  let level = 100;
  const points = [{ date: previous.date, level, value: previous.value }];
  for (const current of values) {
    if (current.date <= previous.date) continue;
    const span = days(previous.date, current.date);
    let gained = current.value - previous.value;
    let base = previous.value;
    for (; flows[next]?.date <= current.date; next++) {
      const flow = flows[next];
      gained += income(flow) - capital(flow);
      base += capital(flow) * (days(flow.date, current.date) / span);
    }
    if (base > 0) level *= 1 + gained / base;
    points.push({ date: current.date, level, value: current.value });
    previous = current;
  }
  return points;
}

/** Une analyse par placement. Calculée une seule fois par état : changer de page ne recalcule rien. */
export const analyseAll = memo((state) => {
  const values = groupBy(state.values, (v) => v.id);
  const flows = groupBy(state.flows, (f) => f.id);
  return Object.values(state.placements).map((p) => analyse(p, values.get(p.id) ?? [], flows.get(p.id) ?? []));
});

const valueDates = memo((state) => [...new Set(state.values.map((v) => v.date))].sort());

/** Ajoute aux points la valeur et le capital d'un placement : les points passent par toutes ses dates de valeur. */
function addTo(points, { values, flows, complete, start }) {
  let v = 0;
  let f = 0;
  let value = 0; // dernier relevé, corrigé des mouvements intervenus depuis
  let invested = complete ? 0 : values[0].value;
  for (const point of points) {
    for (; flows[f]?.date <= point.date; f++) {
      value += capital(flows[f]);
      if (complete || flows[f].date > values[0].date) invested += capital(flows[f]);
    }
    for (; values[v]?.date <= point.date; v++) value = values[v].value;
    if (point.date < start) continue;
    point.value += value;
    point.invested += invested;
  }
}

/** Valeur totale et capital investi à chaque date connue. Un seul passage par placement. */
export function totalSeries(state, results) {
  const points = valueDates(state).map((date) => ({ date, value: 0, invested: 0 }));
  for (const r of results) if (r.value !== null) addTo(points, r);
  return points;
}

export function totals(results) {
  const known = results.filter((r) => r.value !== null);
  const measured = known.filter((r) => r.gain !== null);
  const sum = (list, key) => list.reduce((s, r) => s + r[key], 0);
  return {
    value: sum(known, 'value'),
    invested: sum(measured, 'invested'),
    gain: measured.length ? sum(measured, 'gain') : null,
    revenue: sum(measured, 'revenue'),
    rate: xirr(measured.flatMap((r) => r.cash)),
    unmeasured: known.length - measured.length,
  };
}
