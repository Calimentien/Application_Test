import { day, esc } from './format.js';

// Les graphiques sont dessinés à la largeur réelle de la page, pour que le texte reste lisible.
const width = () => Math.max(280, document.getElementById('view').clientWidth - 34);
const tip = () => document.getElementById('tooltip');

export function showTip(event, text) {
  const el = tip();
  el.textContent = text;
  el.hidden = false;
  el.style.left = `${Math.min(event.clientX + 14, window.innerWidth - el.offsetWidth - 8)}px`;
  el.style.top = `${event.clientY + 14}px`;
}
export const hideTip = () => { tip().hidden = true; };

/** Barres horizontales ; gère les valeurs négatives. rows : [{label, value, text, color, tip}] */
export function barChart(rows) {
  const W = width();
  const narrow = W < 600; // sur téléphone, le nom passe au-dessus de la barre
  const rowH = narrow ? 48 : 30;
  const left = narrow ? 0 : 260;
  const right = 70;
  const chars = Math.floor((narrow ? W : left) / 7.2);
  const min = Math.min(0, ...rows.map((r) => r.value));
  const max = Math.max(0, ...rows.map((r) => r.value));
  const pad = min < 0 ? 56 : 0;
  const x = (v) => left + pad + ((v - min) / (max - min || 1)) * (W - left - right - pad);
  const zero = x(0);
  const body = rows.map((r, i) => {
    const y = i * rowH + (narrow ? 24 : 6);
    const end = x(r.value);
    const w = Math.abs(end - zero);
    const radius = Math.min(4, w);
    const dir = r.value >= 0 ? 1 : -1;
    const path = `M${zero},${y}H${end - dir * radius}Q${end},${y} ${end},${y + radius}V${y + 18 - radius}Q${end},${y + 18} ${end - dir * radius},${y + 18}H${zero}Z`;
    const label = r.label.length > chars ? `${r.label.slice(0, chars - 1)}…` : r.label;
    return `<g data-tip="${esc(r.tip)}"><rect x="0" y="${i * rowH}" width="${W}" height="${rowH}" fill="transparent"/>
      <text class="strong" x="${narrow ? 0 : left - 10}" y="${narrow ? y - 7 : y + 13}" text-anchor="${narrow ? 'start' : 'end'}">${esc(label)}</text>
      <path d="${path}" fill="${r.color}"/>
      <text x="${end + dir * 6}" y="${y + 13}" text-anchor="${dir > 0 ? 'start' : 'end'}">${esc(r.text)}</text></g>`;
  }).join('');
  const h = rows.length * rowH + 4;
  return `<svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(rows.map((r) => `${r.label} : ${r.text}`).join(', '))}">${body}<line x1="${zero}" x2="${zero}" y1="0" y2="${h}" stroke="var(--axis)"/></svg>`;
}

function ticks(min, max) {
  const step0 = (max - min) / 4 || 1;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
  const out = [];
  for (let v = Math.floor(min / step) * step; v < max + step; v += step) out.push(v);
  return out;
}

/**
 * series : [{name, color, points: [{date, y}], hidden?}] ; une série « hidden » n'est pas tracée,
 * mais figure dans la bulle et le tableau des chiffres. today : date marquée d'un trait rouge ;
 * ahead : au-delà de cette date les courbes sont en pointillé. endLabels : dernière valeur écrite au bout de chaque courbe.
 */
export function lineChart(container, series, format, { today, axis = format, ahead = false, endLabels = false } = {}) {
  const W = width();
  const H = 320;
  const m = { l: 70, r: endLabels ? 84 : 16, t: 10, b: 26 };
  const drawn = series.filter((s) => !s.hidden);
  const all = drawn.flatMap((s) => s.points);
  if (all.length < 2) { container.innerHTML = '<p class="muted">Il faut au moins deux dates de valeur pour tracer une courbe.</p>'; return; }
  const times = all.map((p) => Date.parse(p.date));
  const t0 = Math.min(...times);
  const t1 = Math.max(...times);
  const yt = ticks(Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y)));
  const x = (d) => m.l + ((Date.parse(d) - t0) / (t1 - t0 || 1)) * (W - m.l - m.r);
  const y = (v) => m.t + (1 - (v - yt[0]) / (yt[yt.length - 1] - yt[0] || 1)) * (H - m.t - m.b);
  const month = (t) => new Date(t).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const grid = yt.map((v) => `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>
    <text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${esc(axis(v))}</text>`).join('');
  const marks = W < 600 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1];
  const xLabels = marks.map((f, i) =>
    `<text x="${m.l + f * (W - m.l - m.r)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === marks.length - 1 ? 'end' : 'middle'}">${month(t0 + f * (t1 - t0))}</text>`).join('');
  const now = today && Date.parse(today);
  const marker = now >= t0 && now <= t1
    ? `<line x1="${x(today)}" x2="${x(today)}" y1="${m.t}" y2="${H - m.b}" stroke="var(--bad)" stroke-width="2"/>
      <text class="strong" x="${x(today) + (x(today) > W / 2 ? -6 : 6)}" y="${m.t + 12}" text-anchor="${x(today) > W / 2 ? 'end' : 'start'}">Aujourd’hui</text>` : '';
  const polyline = (s, points, dashed) => `<polyline fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${dashed ? 'stroke-dasharray="6 5"' : ''} points="${points.map((p) => `${x(p.date)},${y(p.y)}`).join(' ')}"/>`;
  const lines = drawn.map((s) => {
    const last = s.points[s.points.length - 1];
    const paid = ahead && today ? s.points.filter((p) => p.date <= today) : s.points;
    const due = s.points.slice(Math.max(0, paid.length - 1));
    return `${polyline(s, paid)}${paid.length < s.points.length ? polyline(s, due, true) : ''}
      <circle cx="${x(last.date)}" cy="${y(last.y)}" r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>
      ${endLabels ? `<text class="strong" x="${x(last.date) + 8}" y="${y(last.y) + 4}">${esc(axis(last.y))}</text>` : ''}`;
  }).join('');
  const dates = [...new Set(all.map((p) => p.date))].sort();
  const at = (s, date) => (date > s.points.at(-1).date ? undefined : s.points.filter((q) => q.date <= date).pop());
  const summary = drawn.map((s) => `${s.name} : ${format(s.points[s.points.length - 1].y)}`).join(', ');
  container.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`Courbes. Dernières valeurs : ${summary}`)}">${grid}${xLabels}${lines}${marker}<line class="cross" y1="${m.t}" y2="${H - m.b}" stroke="var(--axis)" visibility="hidden"/></svg><details class="figures"><summary>Voir les chiffres</summary><div class="table-wrap"></div></details>`;

  // Le tableau n'est construit qu'à l'ouverture : il peut compter des centaines de dates.
  const figures = container.querySelector('details');
  figures.ontoggle = () => {
    figures.lastElementChild.innerHTML = `<table><thead><tr><th>Date</th>${series.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr></thead>
      <tbody>${[...dates].reverse().map((date) => `<tr><td>${day(date)}</td>${series.map((s) => {
        const p = at(s, date);
        return `<td>${p ? esc(format(p.y)) : '—'}</td>`;
      }).join('')}</tr>`).join('')}</tbody></table>`;
  };

  const svg = container.querySelector('svg');
  const cross = svg.querySelector('.cross');
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const date = dates.reduce((a, b) => (Math.abs(x(b) - px) < Math.abs(x(a) - px) ? b : a));
    cross.setAttribute('x1', x(date));
    cross.setAttribute('x2', x(date));
    cross.setAttribute('visibility', 'visible');
    const lines2 = series.flatMap((s) => {
      const p = at(s, date);
      return p ? [`${s.name} : ${format(p.y)}`] : [];
    });
    showTip(e, [day(date), ...lines2].join('\n'));
  });
  svg.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); hideTip(); });
}
