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

const FLOWS = ['versement', 'retrait', 'revenu'];

/**
 * Comment réunir deux valeurs d'un même placement à une même date. Plusieurs lignes (ex. plusieurs supports)
 * s'additionnent ; mais à côté d'un montant d'opération, la valeur est un solde courant : on garde le dernier du jour.
 */
function valueCombiner(data, mapping) {
  if (!(mapping.value >= 0 && mapping.amount >= 0)) return (before, value) => before + value;
  const dates = mapping.date >= 0 ? data.map((r) => parseDate(r[mapping.date])).filter(Boolean) : [];
  const newestFirst = dates.length > 1 && dates[0] > dates.at(-1);
  return newestFirst ? (before) => before : (before, value) => value;
}

/** Lecture d'une ligne selon les colonnes choisies : { name, date, kind, amount, value }, null si absent. */
function lineReader({ mapping, organisme, typeMap = {}, fixedName, amountKind }, fallbackDate, unknownTypes) {
  const cell = (row, key) => (mapping[key] >= 0 ? row[mapping[key]] : undefined);
  const kindOf = (row) => {
    if (!(mapping.type >= 0)) return amountKind;
    const label = cell(row, 'type');
    const kind = typeMap[normalize(label)];
    if (!kind && normalize(label)) unknownTypes.add(String(label).trim());
    return kind;
  };
  return (row) => {
    const kind = kindOf(row);
    const amount = parseNumber(cell(row, 'amount'));
    return {
      name: String(cell(row, 'name') ?? '').trim() || fixedName || organisme,
      date: mapping.date >= 0 ? parseDate(cell(row, 'date')) : fallbackDate,
      kind, amount,
      value: parseNumber(cell(row, 'value')) ?? (kind === 'valorisation' ? amount : null),
    };
  };
}

/**
 * Transforme les lignes d'un fichier en enregistrements.
 * profile : { organisme, category, headerRow, mapping, typeMap, fixedName, amountKind }
 */
export function extractRecords(rows, profile, fallbackDate) {
  const { organisme } = profile;
  const data = rows.slice(profile.headerRow + 1).filter((row) => !row.every(isEmpty));
  const unknownTypes = new Set();
  const read = lineReader(profile, fallbackDate, unknownTypes);
  const combine = valueCombiner(data, profile.mapping);
  const values = new Map();
  const flows = [];
  let skipped = 0;

  for (const { name, date, kind, amount, value } of data.map(read)) {
    const base = { id: `${organisme}|${name}`, organisme, name, date };
    const hasValue = !!date && value !== null;
    const hasFlow = !!date && amount !== null && FLOWS.includes(kind);
    if (hasValue) {
      const key = `${base.id}|${date}`;
      const before = values.get(key);
      values.set(key, { ...base, value: before ? combine(before.value, value) : value || 0 }); // jamais « -0 »
    }
    if (hasFlow) flows.push({ ...base, kind, amount: Math.abs(amount) });
    if (!hasValue && !hasFlow && kind !== 'ignorer') skipped++;
  }
  return { values: [...values.values()], flows, skipped, unknownTypes: [...unknownTypes] };
}
