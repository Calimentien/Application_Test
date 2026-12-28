// Page « Prêts ».
import { barChart, lineChart } from './charts.js';
import { isOpen } from './fold.js';
import { day, esc, eur } from './format.js';
import { normalize } from './import.js';
import { byYear, insuranceIncluded, loanCurves, loanRate, loanSummary } from './loans.js';

const euros = (n) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
const tile = ([text, value, note = '']) => `<div class="card"><div class="muted">${text}</div><div class="tile-value">${value}</div>${note ? `<div class="muted">${note}</div>` : ''}</div>`;

const folded = (key, title, heads, rows) => `<details class="card fold" data-fold="${esc(key)}" ${isOpen(key, false) ? 'open' : ''}><summary><h2>${title}</h2></summary>
  <div class="table-wrap"><table><thead><tr>${heads.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;

const MONEY = ['Mensualité', 'Capital', 'Intérêts', 'Assurance', 'Restant dû'];

const insured = (s) => s.insurancePaid + s.insuranceDue > 0;

/** Ce que coûte le crédit, en cumulé. Sans assurance, seuls les intérêts sont montrés. */
function costSection(s, index) {
  const amount = (title, paid, due) => [title, euros(paid), `sur ${euros(paid + due)} au total`];
  const tiles = [amount('Intérêts payés à ce jour', s.interestPaid, s.interestDue)];
  if (insured(s)) {
    tiles.push(amount('Assurance payée à ce jour', s.insurancePaid, s.insuranceDue),
      amount('Coût du crédit à ce jour', s.interestPaid + s.insurancePaid, s.interestDue + s.insuranceDue));
  }
  const legend = (insured(s) ? ['Intérêts + assurance', 'Intérêts', 'Assurance'] : ['Intérêts'])
    .map((name, i) => `<label><span class="swatch" style="background:var(--s${i + 1})"></span>${name}</label>`).join('');
  return `<div class="tiles">${tiles.map(tile).join('')}</div>
    <section class="card"><h2>Coût du crédit cumulé</h2>
      <div class="legend">${legend}<span class="muted">Trait plein : payé · pointillé : à venir</span></div>
      <div data-cost-chart="${index}"></div></section>`;
}

function section(loan, index, today, readOnly) {
  const s = loanSummary(loan, today);
  const progress = Math.round((s.repaid / (s.borrowed || 1)) * 100);
  return `<h2 class="section">${esc(loan.name)}</h2>
    <div class="tiles">${[
      ['Avancement du remboursement', `${progress} %`, `<progress class="loan-progress" max="100" value="${progress}" aria-label="Capital remboursé : ${progress} %"></progress>${euros(s.repaid)} remboursés<br>${s.paidCount} échéances sur ${s.count}`],
      ['Capital restant dû', euros(s.remaining), `sur ${euros(s.borrowed)} empruntés`],
      ['Prochaine échéance', s.next ? euros(s.next[1]) : '—', s.next ? `le ${day(s.next[0])}` : 'prêt soldé'],
      ['Fin du prêt', day(s.end)],
    ].map(tile).join('')}</div>
    ${costSection(s, index)}
    <section class="card"><h2>Capital restant dû</h2><div data-loan-chart="${index}"></div></section>
    ${folded(`annees:${loan.name}`, 'Par année', ['Année', 'Échéances', ...MONEY], byYear(loan).map((y) => [y.year, y.count,
      ...[y.payment, y.capital, y.interest, y.insurance, y.remaining].map(euros)]))}
    ${folded(`echeances:${loan.name}`, 'Toutes les échéances', ['Date', ...MONEY], loan.schedule.map(([date, ...amounts]) => [day(date), ...amounts.map(euros)]))}
    <p class="muted">Calculé à partir de l’échéancier importé, à la date du jour. Seul le tableau d’amortissement de votre banque fait foi.</p>
    ${readOnly ? (loan.organisme ? `<p class="muted">Organisme : ${esc(loan.organisme)}</p>` : '')
    : `<p><label>Organisme prêteur <input type="text" data-lender="${esc(loan.name)}" maxlength="60" value="${esc(loan.organisme ?? '')}"></label></p>`}
    ${readOnly ? '' : `<p><button class="danger" data-remove-loan="${esc(loan.name)}">Supprimer ce prêt</button></p>`}`;
}

const todayIso = () => new Date().toLocaleDateString('sv-SE');
const loansOf = (state) => Object.values(state.loans ?? {});
const summaries = (state) => loansOf(state).map((loan) => ({ loan, ...loanSummary(loan, todayIso()) })).sort((a, b) => b.remaining - a.remaining);
const share = (part, whole) => `${Math.round((part / (whole || 1)) * 100)} %`;
const NONE = '<div class="card empty"><p>Aucun prêt pour le moment.</p></div>';

/** Liste des prêts. La colonne de l'assurance dit si elle est comprise dans la mensualité. */
function loanTable(list) {
  const rows = list.map((s) => ({
    ...s, payment: s.next?.[1] ?? 0, premium: s.next?.[4] ?? 0, included: s.next ? insuranceIncluded(s.next) : true,
  }));
  // Même situation pour tous les prêts assurés : le titre de la colonne suffit. Sinon chaque ligne le précise.
  const cases = new Set(rows.filter((s) => s.premium).map((s) => s.included));
  const mixed = cases.size > 1;
  const insurance = mixed ? 'Assurance / mois' : cases.has(false) ? 'Assurance en plus' : 'dont assurance';
  const columns = ['Emprunté', 'Restant dû', 'Remboursé', 'Mensualité', insurance, 'Intérêts à payer', 'Fin'];
  const premium = (s) => (s.premium ? `${euros(s.premium)}${mixed && s.included !== null ? ` (${s.included ? 'incluse' : 'en plus'})` : ''}` : '—');
  const line = (name, s) => `<tr><td>${name}${s.loan?.organisme ? `<div class="muted">${esc(s.loan.organisme)}</div>` : ''}</td>${[euros(s.borrowed), euros(s.remaining), share(s.repaid, s.borrowed),
    s.payment ? euros(s.payment) : '—', premium(s), euros(s.interestDue), day(s.end)].map((v, i) => `<td data-label="${columns[i]}">${v}</td>`).join('')}</tr>`;
  const sum = (key) => rows.reduce((t, s) => t + s[key], 0);
  const total = { borrowed: sum('borrowed'), remaining: sum('remaining'), repaid: sum('repaid'), interestDue: sum('interestDue'),
    payment: sum('payment'), premium: sum('premium'), included: null, end: rows.reduce((m, s) => (s.end > m ? s.end : m), '') };
  return `<div class="table-wrap"><table class="cards"><thead><tr>${['Prêt', ...columns].map((c) => `<th>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((s) => line(`<a href="#/prets/${encodeURIComponent(s.loan.name)}">${esc(s.loan.name)}</a>`, s)).join('')}
    ${rows.length > 1 ? line('<strong>Total</strong>', total) : ''}</tbody></table></div>`;
}

const filters = { text: '', organisme: '' };
const matching = (list) => list.filter((s) => (!filters.organisme || s.loan.organisme === filters.organisme)
  && normalize(s.loan.name).includes(normalize(filters.text)));

/** « Liste prêts » : mêmes filtres que « Liste placements ». Seul le tableau est redessiné pendant la saisie. */
function renderList(root, state) {
  const list = summaries(state);
  const organismes = [...new Set(list.map((s) => s.loan.organisme).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  if (!organismes.includes(filters.organisme)) filters.organisme = '';
  const table = () => (matching(list).length ? loanTable(matching(list)) : '<p class="muted">Aucun prêt ne correspond.</p>');
  root.innerHTML = `<section class="card">
    <div class="filters"><input type="text" id="p-text" aria-label="Filtrer par nom" placeholder="Filtrer par nom" value="${esc(filters.text)}">
      <select id="p-organisme" aria-label="Tous les organismes"><option value="">Tous les organismes</option>
        ${organismes.map((o) => `<option ${o === filters.organisme ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>
    <div id="loan-rows">${table()}</div>
    <p class="muted">Ouvrez un prêt pour voir son détail, indiquer son organisme ou le supprimer.</p></section>`;
  for (const key of ['text', 'organisme']) {
    const control = root.querySelector(`#p-${key}`);
    control.oninput = () => { filters[key] = control.value; root.querySelector('#loan-rows').innerHTML = table(); };
  }
}

/** Partie « Prêts » de la synthèse. */
export function loanSynthesis(state) {
  const list = summaries(state);
  return list.length ? `<section class="card"><h2>Situation des prêts au ${day(todayIso())}</h2>${loanTable(list)}</section>` : NONE;
}

/** Partie « Prêts » de la comparaison : loanCurveChart() trace ensuite les courbes. */
export function loanComparison(state) {
  const list = summaries(state);
  if (!list.length) return NONE;
  const bars = (title, note, value, text) => `<section class="card"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}${barChart(list
    .map((s) => ({ s, v: value(s) })).filter((r) => r.v !== null).sort((a, b) => b.v - a.v)
    .map(({ s, v }) => ({ label: s.loan.name, value: v, text: text(v, s), color: 'var(--s1)', tip: `${s.loan.name}\n${text(v, s)}` })))}</section>`;
  return `${bars('Avancement du remboursement', 'Part du capital remboursé à ce jour.', (s) => s.repaid / (s.borrowed || 1), (v) => `${Math.round(v * 100)} %`)}
    ${bars('Taux annuel estimé', 'Déduit des intérêts de l’échéancier, assurance non comprise.', (s) => loanRate(s.loan), (v) => `${(v * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`)}
    ${bars('Coût total du crédit', 'Intérêts et assurance, payés et à payer.', (s) => s.interestPaid + s.interestDue + s.insurancePaid + s.insuranceDue, (v) => eur(v))}
    <section class="card"><h2>Évolution du capital restant dû</h2>
      <div class="legend">${list.slice(0, 6).map((s, i) => `<label><span class="swatch" style="background:var(--s${i + 1})"></span>${esc(s.loan.name)}</label>`).join('')}</div>
      <div id="loans-chart"></div></section>`;
}

export function loanCurveChart(root, state) {
  const container = root.querySelector('#loans-chart');
  if (!container) return;
  lineChart(container, summaries(state).slice(0, 6).map((s, i) => ({
    name: s.loan.name, color: `var(--s${i + 1})`, points: s.loan.schedule.map((r) => ({ date: r[0], y: r[5] })),
  })), eur, { today: todayIso() });
}

/** Le détail du prêt choisi (« name »), sinon la liste de tous les prêts. */
export function renderLoans(root, state, name, actions, readOnly) {
  const loans = Object.values(state.loans ?? {}).filter((l) => !name || l.name === name);
  if (!loans.length) {
    root.innerHTML = `<div class="card empty"><p>Aucun prêt pour le moment.</p>
      ${readOnly ? '' : '<p class="muted">Importez un tableau d’amortissement (Excel ou CSV) avec le bouton « + Importer » : colonnes date, capital, intérêts et capital restant dû.</p>'}</div>`;
    return;
  }
  if (!name) { renderList(root, state); return; }
  const today = todayIso();
  root.innerHTML = `<p class="muted">Vos crédits sont suivis à part : ils n’entrent ni dans la valeur ni dans le rendement de vos placements.</p>
    ${loans.map((loan, i) => section(loan, i, today, readOnly)).join('')}`;
  loans.forEach((loan, i) => {
    const curves = loanCurves(loan);
    const serie = (name, key, extra) => ({ name, ...extra, points: curves.map((c) => ({ date: c.date, y: c[key] })) });
    lineChart(root.querySelector(`[data-loan-chart="${i}"]`), [
      serie('Capital restant dû', 'remaining', { color: 'var(--s1)' }),
      serie('Capital remboursé ce mois', 'capital', { hidden: true }),
    ], euros, { today, axis: eur });
    const costs = insured(loanSummary(loan, today))
      ? [serie('Intérêts + assurance', 'cost', { color: 'var(--s1)' }), serie('Intérêts', 'interest', { color: 'var(--s2)' }), serie('Assurance', 'insurance', { color: 'var(--s3)' })]
      : [serie('Intérêts', 'interest', { color: 'var(--s1)' })];
    lineChart(root.querySelector(`[data-cost-chart="${i}"]`), costs, euros, { today, axis: eur, ahead: true, endLabels: true });
  });
  for (const el of root.querySelectorAll('[data-lender]')) el.onchange = () => actions.lender(el.dataset.lender, el.value.trim());
  for (const el of root.querySelectorAll('[data-remove-loan]')) el.onclick = () => actions.removeLoan(el.dataset.removeLoan);
}
