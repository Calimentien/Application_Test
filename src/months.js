// Rendement et gain mois par mois.
import { beforeMonth, days, monthEnd, nextMonth } from './dates.js';
import { lastIndexAt } from './lists.js';
import { capital, income } from './perf.js';

/** Valeur d'une courbe à une date ; entre deux points, « between(a, b, part) » donne la progression. */
function curveAt(points, key, date, between) {
  const i = lastIndexAt(points, date);
  if (i < 0) return points[0][key];
  if (i === points.length - 1) return points[i][key];
  const [a, b] = [points[i], points[i + 1]];
  return between(a[key], b[key], days(a.date, date) / days(a.date, b.date));
}
const steady = (a, b, part) => a + (b - a) * part;
const compound = (a, b, part) => (b > 0 ? a * (b / a) ** part : steady(a, b, part));
const levelAt = (index, date) => curveAt(index, 'level', date, compound);

/** Rendement d'un placement entre deux dates et sa valeur au départ, ou null s'il n'existe pas alors. */
function returnBetween({ index, firstValue }, before, last) {
  const from = before > index[0].date ? before : index[0].date;
  const to = last < index.at(-1).date ? last : index.at(-1).date;
  if (to <= from) return null;
  return {
    rate: levelAt(index, to) / levelAt(index, from) - 1,
    opening: index[lastIndexAt(index, from)].value || firstValue,
  };
}

/**
 * Rendement de chaque mois pour un ensemble de placements, pondéré par leur valeur en début de mois.
 * Renvoie [{month, rate, partial}] ; « partial » : le mois n'est pas couvert en entier.
 */
export function monthlyReturns(results) {
  const measured = results.filter((r) => r.index?.length > 1)
    .map(({ index }) => ({ index, firstValue: index.find((p) => p.value > 0)?.value ?? 0 }));
  if (!measured.length) return [];
  const start = measured.map((r) => r.index[0].date).sort()[0];
  const end = measured.map((r) => r.index.at(-1).date).sort().at(-1);
  const months = [];
  let before = beforeMonth(start.slice(0, 7));
  for (let month = start.slice(0, 7); month <= end.slice(0, 7); month = nextMonth(month)) {
    const last = monthEnd(month);
    const parts = measured.map((r) => returnBetween(r, before, last)).filter(Boolean);
    before = last;
    const weight = parts.reduce((s, p) => s + p.opening, 0);
    if (weight <= 0) continue;
    const gained = parts.reduce((s, p) => s + p.rate * p.opening, 0);
    months.push({ month, rate: gained / weight, partial: start > `${month}-01` || end < last });
  }
  return months;
}

const compounded = (months) => months.reduce((product, m) => product * (1 + m.rate), 1);
const fullMonths = (months) => months.filter((m) => !m.partial);

/** Moyenne géométrique des mois complets, sur les `count` derniers s'il est donné. null sans mois complet. */
export function averageReturn(months, count) {
  const full = fullMonths(months).slice(count ? -count : 0);
  return full.length ? compounded(full) ** (1 / full.length) - 1 : null;
}

/** Rendement cumulé (non annualisé) des `count` derniers mois complets ; null s'il n'y en a pas assez. */
export function periodReturn(months, count) {
  const full = fullMonths(months).slice(-count);
  return full.length < count ? null : compounded(full) - 1;
}

/** Gain en euros cumulé depuis le départ, à chaque date de valeur d'un placement. Un seul passage. */
function gainPoints({ index, flows, complete }) {
  const [first] = index;
  const base = complete ? 0 : first.value;
  let next = 0;
  let moved = 0;
  return index.map(({ date, value }, i) => {
    for (; flows[next]?.date <= date; next++) {
      if (complete || flows[next].date > first.date) moved += income(flows[next]) - capital(flows[next]);
    }
    const opening = i === 0 && (!complete || value === 0); // avant le premier versement
    return { date, gain: opening ? 0 : value - base + moved };
  });
}

/**
 * Gain en euros des `count` derniers mois complets (la même période que periodReturn) ; null s'il n'y en a pas assez.
 * Entre deux relevés éloignés, le gain est réparti régulièrement. months : monthlyReturns(results), si déjà calculé.
 */
export function periodGain(results, count, months = monthlyReturns(results)) {
  const full = fullMonths(months).slice(-count);
  if (full.length < count) return null;
  const [from, to] = [beforeMonth(full[0].month), monthEnd(full.at(-1).month)];
  return results.filter((r) => r.gain !== null && r.index?.length > 1).reduce((total, r) => {
    const points = gainPoints(r);
    return total + curveAt(points, 'gain', to, steady) - curveAt(points, 'gain', from, steady);
  }, 0);
}
