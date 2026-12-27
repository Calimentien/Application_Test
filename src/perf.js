// Calculs de performance.

const DAY = 86400000;
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Argent qui entre (+) ou sort (−) du placement. Les revenus sortent, mais comptent comme un gain. */
const capital = (f) => (f.kind === 'versement' ? f.amount : f.kind === 'retrait' ? -f.amount : 0);
const income = (f) => (f.kind === 'revenu' ? f.amount : 0);

/** Taux de rendement interne annualisé. cashflows : [{date, amount}], amount < 0 = argent investi. */
export function xirr(cashflows) {
  if (!cashflows.some((c) => c.amount > 0) || !cashflows.some((c) => c.amount < 0)) return null;
  const t0 = cashflows.reduce((m, c) => (c.date < m ? c.date : m), cashflows[0].date);
  const items = cashflows.map((c) => [days(t0, c.date) / 365, c.amount]);
  if (items.every(([t]) => t === 0)) return null;
  const npv = (rate) => items.reduce((sum, [t, a]) => sum + a / (1 + rate) ** t, 0);
  let low = -0.9999;
  let high = 10;
  if (npv(low) * npv(high) > 0) return null;
  for (let i = 0; i < 100; i++) {
    const mid = (low + high) / 2;
    if (npv(low) * npv(mid) <= 0) high = mid;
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
  const last = values[values.length - 1];
  const start = complete && flows.length && flows[0].date < first.date ? flows[0].date : first.date;

  const counted = flows.filter((f) => f.date <= last.date && (complete || f.date > first.date));
  const cash = complete ? [] : [{ date: first.date, amount: -first.value }];
  for (const f of counted) cash.push({ date: f.date, amount: income(f) - capital(f) });
  cash.push({ date: last.date, amount: last.value });

  const invested = (complete ? 0 : first.value) + counted.reduce((s, f) => s + capital(f), 0);
  const revenue = counted.reduce((s, f) => s + income(f), 0);
  const known = complete || counted.length > 0 || values.length > 1;
  const gain = known ? last.value + revenue - invested : null;
  const duration = days(start, last.date);
  // Annualiser une durée très courte donne des chiffres trompeurs.
  const rate = known && duration >= 90 ? xirr(cash) : null;

  return {
    placement, complete, start, date: last.date, duration,
    value: last.value, invested, revenue, gain, rate,
    cash: known ? cash : [],
    pending: flows.filter((f) => f.date > last.date).length,
    index: indexSeries(complete, values, flows),
  };
}

/** Indice base 100 : évolution hors effet des versements et retraits (Dietz modifié chaîné). */
export function indexSeries(complete, values, flows) {
  if (!values.length) return [];
  const points = [];
  let level = 100;
  let previous = values[0];
  if (complete && flows.length && flows[0].date < previous.date) {
    previous = { date: flows[0].date, value: 0, opening: true };
  }
  points.push({ date: previous.date, level });
  for (const current of values) {
    if (current.date <= previous.date) continue;
    const span = days(previous.date, current.date);
    let net = 0;
    let gained = 0;
    let base = previous.value;
    for (const f of flows) {
      const inside = f.date <= current.date && (f.date > previous.date || (previous.opening && f.date === previous.date));
      if (!inside) continue;
      net += capital(f);
      gained += income(f);
      base += capital(f) * (days(f.date, current.date) / span);
    }
    if (base > 0) level *= 1 + (current.value + gained - previous.value - net) / base;
    points.push({ date: current.date, level });
    previous = current;
  }
  return points;
}

const byId = (list) => {
  const groups = new Map();
  for (const r of list) (groups.get(r.id) ?? groups.set(r.id, []).get(r.id)).push(r);
  return (id) => groups.get(id) ?? [];
};

export function analyseAll(state) {
  const values = byId(state.values);
  const flows = byId(state.flows);
  return Object.values(state.placements).map((p) => analyse(p, values(p.id), flows(p.id)));
}

/** Valeur totale et capital investi à chaque date connue. Un seul passage par placement. */
export function totalSeries(state, results) {
  const series = [...new Set(state.values.map((v) => v.date))].sort().map((date) => ({ date, value: 0, invested: 0 }));
  const values = byId(state.values);
  const flows = byId(state.flows);
  for (const r of results.filter((x) => x.value !== null)) {
    const own = values(r.placement.id);
    const moves = flows(r.placement.id);
    let v = 0;
    let f = 0;
    let last;
    let since = []; // mouvements intervenus depuis le dernier relevé
    let invested = r.complete ? 0 : own[0].value;
    for (const point of series) {
      while (v < own.length && own[v].date <= point.date) last = own[v++];
      while (f < moves.length && moves[f].date <= point.date) {
        const flow = moves[f++];
        since.push(flow);
        if (r.complete || flow.date > own[0].date) invested += capital(flow);
      }
      since = since.filter((x) => !last || x.date > last.date);
      if (point.date < r.start) continue;
      point.value += (last?.value ?? 0) + since.reduce((s, x) => s + capital(x), 0);
      point.invested += invested;
    }
  }
  return series;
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
