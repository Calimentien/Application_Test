// Prêts que je rembourse : lecture d'un échéancier (tableau d'amortissement) et chiffres qui en découlent.
// Ce sont des dettes : ils ne comptent jamais dans la valeur ni le rendement des placements.
import { normalize } from './import.js';
import { parseDate, parseNumber } from './parse.js';

/** Position des colonnes d'un échéancier dans une ligne d'en-têtes, ou null si ce n'en est pas un. */
function columnsOf(row) {
  const heads = row.map((c) => normalize(String(c ?? '')));
  const find = (test) => heads.findIndex((h) => test.test(h));
  const columns = {
    date: find(/^(date|echeance)/),
    payment: find(/^(mensualite|montant)/),
    capital: find(/^(capital( (amorti|rembourse))?|amortissement)$/),
    interest: find(/^interet/),
    insurance: find(/^assurance/),
    remaining: find(/(restant|crd)/),
  };
  return ['date', 'capital', 'interest', 'remaining'].every((k) => columns[k] >= 0) ? columns : null;
}

const headerOf = (rows) => rows.slice(0, 20).findIndex((r) => columnsOf(r));
export const isSchedule = (rows) => headerOf(rows) >= 0;

/** Échéances : [date, mensualité, capital, intérêts, assurance, capital restant dû]. */
export function readSchedule(rows) {
  const header = headerOf(rows);
  const columns = columnsOf(rows[header]);
  const schedule = [];
  for (const row of rows.slice(header + 1)) {
    const date = parseDate(row[columns.date]);
    if (!date) continue; // ligne de total ou commentaire
    const amount = (key) => (columns[key] < 0 ? 0 : parseNumber(row[columns[key]]));
    const [capital, interest, remaining] = ['capital', 'interest', 'remaining'].map(amount);
    const insurance = amount('insurance') ?? 0;
    if ([capital, interest, remaining].includes(null)) throw new Error(`échéancier : montant illisible à la date du ${date}.`);
    const payment = (columns.payment >= 0 && parseNumber(row[columns.payment])) || Math.round((capital + interest + insurance) * 100) / 100;
    if (schedule.length && date <= schedule.at(-1)[0]) throw new Error('échéancier : les dates doivent se suivre, de la plus ancienne à la plus récente.');
    schedule.push([date, payment, capital, interest, insurance, remaining]);
  }
  if (!schedule.length) throw new Error('échéancier : aucune échéance lisible.');
  return schedule;
}

const total = (rows, i) => rows.reduce((s, r) => s + r[i], 0);

/** Où en est le prêt à la date donnée (échéances du jour comprises). */
export function loanSummary({ schedule }, today) {
  const paid = schedule.filter((r) => r[0] <= today);
  const due = schedule.slice(paid.length);
  const borrowed = schedule[0][2] + schedule[0][5];
  return {
    borrowed,
    remaining: paid.length ? paid.at(-1)[5] : borrowed,
    repaid: total(paid, 2),
    interestPaid: total(paid, 3),
    interestDue: total(due, 3),
    insurancePaid: total(paid, 4),
    insuranceDue: total(due, 4),
    paidCount: paid.length,
    count: schedule.length,
    next: due[0] ?? null,
    end: schedule.at(-1)[0],
  };
}

/** Taux annuel déduit de l'échéancier (échéances mensuelles) : la médiane ignore une première ou dernière échéance atypique. */
export function loanRate({ schedule }) {
  const rates = schedule.map(([, , capital, interest, , remaining]) => (interest * 12) / (capital + remaining))
    .filter(Number.isFinite).sort((a, b) => a - b);
  return rates.length ? rates[Math.floor(rates.length / 2)] : null;
}

/** La mensualité de cette échéance comprend-elle l'assurance ? */
export const insuranceIncluded = ([, payment, capital, interest, insurance]) =>
  Math.abs(payment - capital - interest - insurance) <= Math.abs(payment - capital - interest);

/** Courbes du prêt, après chaque échéance : capital restant dû, capital du mois, intérêts et assurance payés depuis le début. */
export function loanCurves({ schedule }) {
  let interest = 0;
  let insurance = 0;
  const cents = (n) => Math.round(n * 100) / 100;
  return schedule.map(([date, , capital, paid, premium, remaining]) => {
    interest += paid;
    insurance += premium;
    return { date, remaining, capital, interest: cents(interest), insurance: cents(insurance), cost: cents(interest + insurance) };
  });
}

/** Totaux par année civile : [{year, count, payment, capital, interest, insurance, remaining}]. */
export function byYear({ schedule }) {
  const years = new Map();
  for (const row of schedule) {
    const year = row[0].slice(0, 4);
    (years.get(year) ?? years.set(year, []).get(year)).push(row);
  }
  return [...years].map(([year, rows]) => ({
    year, count: rows.length, payment: total(rows, 1), capital: total(rows, 2), interest: total(rows, 3), insurance: total(rows, 4), remaining: rows.at(-1)[5],
  }));
}
