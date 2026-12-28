// Courbes dans le temps, avec leur bulle au survol et le tableau de leurs chiffres.
import { hideTip, showTip, width } from './charts.js';
import { day, esc } from './format.js';
import { lastIndexAt } from './lists.js';

const HEIGHT = 320;
const NARROW = 600;

/** Graduations rondes qui encadrent les valeurs. */
function ticks(min, max) {
  const step0 = (max - min) / 4 || 1;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
  const out = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v);
  return out;
}

const extent = (numbers) => numbers.reduce(([min, max], n) => [Math.min(min, n), Math.max(max, n)], [Infinity, -Infinity]);
const round = (n) => Math.round(n * 10) / 10; // au dixième de pixel : un tracé trois fois plus court, identique à l'œil

/** Passage des dates et des montants aux pixels. */
function scaleOf(points, right) {
  const W = width();
  const area = { left: 70, right: W - right, top: 10, bottom: HEIGHT - 26 };
  const [t0, t1] = extent(points.map((p) => Date.parse(p.date)));
  const levels = ticks(...extent(points.map((p) => p.y)));
  const [low, high] = [levels[0], levels.at(-1)];
  return {
    W, area, levels, t0, t1,
    x: (date) => round(area.left + ((Date.parse(date) - t0) / (t1 - t0 || 1)) * (area.right - area.left)),
    y: (value) => round(area.top + (1 - (value - low) / (high - low || 1)) * (area.bottom - area.top)),
  };
}

const monthOf = (time) => new Date(time).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });

function grid({ W, area, levels, t0, t1, y }, axis) {
  const rows = levels.map((v) => `<line x1="${area.left}" x2="${area.right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>
    <text x="${area.left - 8}" y="${y(v) + 4}" text-anchor="end">${esc(axis(v))}</text>`);
  const marks = W < NARROW ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  const anchor = (f) => (f === 0 ? 'start' : f === 1 ? 'end' : 'middle');
  const dates = marks.map((f) => `<text x="${area.left + f * (area.right - area.left)}" y="${HEIGHT - 6}" text-anchor="${anchor(f)}">${monthOf(t0 + f * (t1 - t0))}</text>`);
  return [...rows, ...dates].join('');
}

/** Trait rouge à la date du jour, si elle est dans la période tracée. */
function todayMark({ W, area, t0, t1, x }, today) {
  const now = today && Date.parse(today);
  if (!(now >= t0 && now <= t1)) return '';
  const at = x(today);
  const [shift, anchor] = at > W / 2 ? [-6, 'end'] : [6, 'start'];
  return `<line x1="${at}" x2="${at}" y1="${area.top}" y2="${area.bottom}" stroke="var(--bad)" stroke-width="2"/>
    <text class="strong" x="${at + shift}" y="${area.top + 12}" text-anchor="${anchor}">Aujourd’hui</text>`;
}

/** Une courbe ; après « splitAt », elle continue en pointillé. */
function line({ x, y }, { color, points }, splitAt, endLabel) {
  const path = (part, dashed) => `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${dashed ? 'stroke-dasharray="6 5"' : ''} points="${part.map((p) => `${x(p.date)},${y(p.y)}`).join(' ')}"/>`;
  const last = points.at(-1);
  const split = splitAt ? lastIndexAt(points, splitAt) + 1 : points.length;
  return `${path(points.slice(0, split))}${split < points.length ? path(points.slice(Math.max(0, split - 1)), true) : ''}
    <circle cx="${x(last.date)}" cy="${y(last.y)}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"/>
    ${endLabel ? `<text class="strong" x="${x(last.date) + 8}" y="${y(last.y) + 4}">${esc(endLabel(last.y))}</text>` : ''}`;
}

/** Le point d'une courbe valable à une date ; rien après sa fin. */
const pointAt = ({ points }, date) => (date > points.at(-1).date ? undefined : points[lastIndexAt(points, date)]);

function figuresTable(series, dates, format) {
  const row = (date) => `<tr><td>${day(date)}</td>${series.map((s) => {
    const p = pointAt(s, date);
    return `<td>${p ? esc(format(p.y)) : '—'}</td>`;
  }).join('')}</tr>`;
  return `<table><thead><tr><th>Date</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead>
    <tbody>${[...dates].reverse().map(row).join('')}</tbody></table>`;
}

/** Repère vertical et bulle, à la date la plus proche du pointeur. */
function bindHover(svg, { W, x }, series, dates, format) {
  const cross = svg.querySelector('.cross');
  const marks = dates.map((date) => ({ date, at: x(date) })); // calculé une fois, pas à chaque mouvement
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const { date, at } = marks.reduce((a, b) => (Math.abs(b.at - px) < Math.abs(a.at - px) ? b : a));
    cross.setAttribute('x1', at);
    cross.setAttribute('x2', at);
    cross.setAttribute('visibility', 'visible');
    const texts = series.map((s) => [s.name, pointAt(s, date)]).filter(([, p]) => p).map(([name, p]) => `${name} : ${format(p.y)}`);
    showTip(e, [day(date), ...texts].join('\n'));
  });
  svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); hideTip(); });
}

/**
 * series : [{name, color, points: [{date, y}], hidden?}], points triés par date ; une série « hidden » n'est pas tracée,
 * mais figure dans la bulle et le tableau des chiffres. today : date marquée d'un trait rouge ;
 * ahead : au-delà de cette date les courbes sont en pointillé. endLabels : dernière valeur écrite au bout de chaque courbe.
 */
export function lineChart(container, series, format, { today, axis = format, ahead = false, endLabels = false } = {}) {
  const drawn = series.filter((s) => !s.hidden);
  const all = drawn.flatMap((s) => s.points);
  if (all.length < 2) { container.innerHTML = '<p class="muted">Il faut au moins deux dates de valeur pour tracer une courbe.</p>'; return; }
  const scale = scaleOf(all, endLabels ? 84 : 16);
  const lines = drawn.map((s) => line(scale, s, ahead ? today : undefined, endLabels ? axis : null)).join('');
  const summary = drawn.map((s) => `${s.name} : ${format(s.points.at(-1).y)}`).join(', ');
  container.innerHTML = `<svg viewBox="0 0 ${scale.W} ${HEIGHT}" role="img" aria-label="${esc(`Courbes. Dernières valeurs : ${summary}`)}">${grid(scale, axis)}${lines}${todayMark(scale, today)}<line class="cross" y1="${scale.area.top}" y2="${scale.area.bottom}" stroke="var(--axis)" visibility="hidden"/></svg><details class="figures"><summary>Voir les chiffres</summary><div class="table-wrap"></div></details>`;

  const dates = [...new Set(all.map((p) => p.date))].sort();
  bindHover(container.querySelector('svg'), scale, series, dates, format);
  // Le tableau n'est construit qu'à l'ouverture, et retiré à la fermeture : il peut compter des centaines de dates.
  const figures = container.querySelector('details');
  figures.ontoggle = () => { figures.lastElementChild.innerHTML = figures.open ? figuresTable(series, dates, format) : ''; };
}
