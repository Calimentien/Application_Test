import { parseDate, parseNumber } from './parse.js';

export const CATEGORIES = ['Crowdlending', 'Crowdfunding', 'Assurance-vie / PER', 'PEA / compte-titres', 'Livrets', 'SCPI', 'Crypto', 'Autre'];

export const KINDS = {
  valorisation: 'Valeur du placement à la date',
  versement: 'Versement (argent que j’ajoute)',
  retrait: 'Retrait (argent que je reprends)',
  revenu: 'Revenu versé hors du placement',
  ignorer: 'Ignorer',
};

export const normalize = (s) =>
  String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');

const isEmpty = (c) => c === null || c === undefined || String(c).trim() === '';

/** La ligne d'en-têtes est la première des plus remplies (les exports ont souvent un préambule). */
export function findHeaderRow(rows) {
  const counts = rows.slice(0, 30).map((r) => r.filter((c) => !isEmpty(c)).length);
  const max = Math.max(0, ...counts);
  return Math.max(0, counts.findIndex((n) => n === max));
}

export function headersOf(rows, headerRow) {
  return (rows[headerRow] ?? []).map((c, i) => (isEmpty(c) ? `Colonne ${i + 1}` : String(c).trim()));
}

export const signatureOf = (headers) => headers.map(normalize).join('|');

export function guessKind(label) {
  const s = normalize(label);
  if (/interet|dividende|coupon|loyer/.test(s)) return 'revenu';
  if (/retrait|rachat|vente|sortie/.test(s)) return 'retrait';
  if (/versement|depot|apport|achat|souscription|alimentation/.test(s)) return 'versement';
  if (/solde|valorisation|valeur|encours/.test(s)) return 'valorisation';
  return 'ignorer';
}

export function guessMapping(headers) {
  const find = (re) => headers.findIndex((h) => re.test(normalize(h)));
  const date = find(/date/);
  const name = find(/libelle du (placement|contrat|compte)|placement|support|produit|contrat|compte|projet|nom/);
  const type = find(/^type|nature|operation|sens/);
  const value = find(/valorisation|valeur|solde|encours/);
  const amount = headers.findIndex((h, i) => i !== value && /montant|somme|amount/.test(normalize(h)));
  return { date, name, type, value, amount };
}

/** Valeurs distinctes de la colonne « type », à associer à un sens. */
export function typeValues(rows, headerRow, column) {
  if (column < 0) return [];
  const seen = new Map();
  for (const row of rows.slice(headerRow + 1)) {
    const raw = row[column];
    if (!isEmpty(raw)) seen.set(normalize(raw), String(raw).trim());
  }
  return [...seen].map(([key, label]) => ({ key, label }));
}

/**
 * Transforme les lignes d'un fichier en enregistrements.
 * profile : { organisme, category, headerRow, mapping, typeMap, fixedName, amountKind }
 */
export function extractRecords(rows, profile, fallbackDate) {
  const { mapping, organisme, typeMap = {}, fixedName, amountKind } = profile;
  const values = new Map();
  const flows = [];
  let skipped = 0;
  const unknownTypes = new Set();
  // Valeur à côté d'un montant d'opération = solde courant : on garde le dernier de la journée, sans additionner.
  const runningBalance = mapping.value >= 0 && mapping.amount >= 0;
  const data = rows.slice(profile.headerRow + 1);
  const dated = mapping.date >= 0 ? data.map((r) => parseDate(r[mapping.date])).filter(Boolean) : [];
  const newestFirst = dated.length > 1 && dated[0] > dated[dated.length - 1];

  for (const row of data) {
    if (row.every(isEmpty)) continue;
    const date = mapping.date >= 0 ? parseDate(row[mapping.date]) : fallbackDate;
    const name = (mapping.name >= 0 ? String(row[mapping.name] ?? '').trim() : '') || fixedName || organisme;
    const id = `${organisme}|${name}`;
    let used = false;

    let kind = amountKind;
    if (mapping.type >= 0) {
      const key = normalize(row[mapping.type]);
      kind = typeMap[key];
      if (!kind && key) unknownTypes.add(String(row[mapping.type]).trim());
    }

    const amount = mapping.amount >= 0 ? parseNumber(row[mapping.amount]) : null;
    let value = mapping.value >= 0 ? parseNumber(row[mapping.value]) : null;
    if (value === null && kind === 'valorisation') value = amount;

    if (date && value !== null) {
      // Plusieurs lignes d'un même placement à une même date (ex. plusieurs supports) s'additionnent.
      const key = `${id}|${date}`;
      const previous = values.get(key);
      let total = (previous?.value ?? 0) + value;
      if (runningBalance && previous) total = newestFirst ? previous.value : value;
      values.set(key, { id, organisme, name, date, value: total });
      used = true;
    }
    if (date && amount !== null && ['versement', 'retrait', 'revenu'].includes(kind)) {
      flows.push({ id, organisme, name, date, kind, amount: Math.abs(amount) });
      used = true;
    }
    if (!used && kind !== 'ignorer') skipped++;
  }
  return { values: [...values.values()], flows, skipped, unknownTypes: [...unknownTypes] };
}
