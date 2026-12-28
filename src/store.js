// État de l'application et fusion des imports (sans doublons).
import { MAX_MONTHS } from './alerts.js';

export const emptyState = () => ({ version: 1, placements: {}, values: [], flows: [], profiles: {}, imports: [] });

const flowKey = (f) => `${f.id}|${f.date}|${f.kind}|${f.amount.toFixed(2)}`;

/** Fusionne un import. Les exports qui se chevauchent ne créent pas de doublons. */
export function merge(state, { values, flows, details = {} }, category) {
  const next = structuredClone(state);
  let added = 0;
  let updated = 0;

  for (const r of [...values, ...flows]) {
    next.placements[r.id] ??= { id: r.id, organisme: r.organisme, name: r.name, category };
  }

  // Détail propre à un organisme : on garde celui de l'export le plus récent.
  for (const [id, detail] of Object.entries(details)) {
    const placement = next.placements[id];
    if (!placement || placement.details?.date > detail.date) continue;
    placement.details = detail;
    if (detail.rewrites) {
      const dates = new Set(values.filter((v) => v.id === id).map((v) => v.date));
      next.values = next.values.filter((v) => v.id !== id || dates.has(v.date));
    }
  }

  const byDate = new Map(next.values.map((v) => [`${v.id}|${v.date}`, v]));
  for (const { id, date, value } of values) {
    const existing = byDate.get(`${id}|${date}`);
    if (!existing) { byDate.set(`${id}|${date}`, { id, date, value }); added++; }
    else if (existing.value !== value) { existing.value = value; updated++; }
  }
  next.values = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Deux opérations identiques dans un même fichier sont légitimes : on compare les nombres d'occurrences.
  const known = new Map();
  for (const f of next.flows) known.set(flowKey(f), (known.get(flowKey(f)) ?? 0) + 1);
  for (const { id, date, kind, amount } of flows) {
    const key = flowKey({ id, date, kind, amount });
    if (known.get(key) > 0) known.set(key, known.get(key) - 1);
    else { next.flows.push({ id, date, kind, amount }); added++; }
  }
  next.flows.sort((a, b) => a.date.localeCompare(b.date));

  return { state: next, added, updated };
}

export function removePlacement(state, id) {
  const next = structuredClone(state);
  delete next.placements[id];
  next.values = next.values.filter((v) => v.id !== id);
  next.flows = next.flows.filter((f) => f.id !== id);
  return next;
}

/** Un nouvel échéancier du même nom remplace l'ancien ; sans organisme indiqué, on garde le précédent. */
export function setLoan(state, name, schedule, organisme) {
  const next = structuredClone(state);
  const bank = organisme ?? next.loans?.[name]?.organisme;
  next.loans = { ...next.loans, [name]: { name, ...(bank && { organisme: bank }), schedule } };
  return next;
}

export function removeLoan(state, name) {
  const next = structuredClone(state);
  delete next.loans?.[name];
  return next;
}

/** Sauvegarde d'un seul placement (un organisme) ou d'un seul prêt. « partial » : à restaurer sans toucher au reste. */
export function extract(state, { organisme, loan }) {
  const part = { ...emptyState(), partial: true };
  if (loan !== undefined) return { ...part, loans: { [loan]: state.loans[loan] } };
  part.placements = Object.fromEntries(Object.entries(state.placements).filter(([, p]) => p.organisme === organisme));
  for (const key of ['values', 'flows']) part[key] = state[key].filter((r) => Object.hasOwn(part.placements, r.id));
  part.profiles = Object.fromEntries(Object.entries(state.profiles).filter(([, p]) => p.organisme === organisme));
  part.imports = (state.imports ?? []).filter((e) => e.organisme === organisme);
  return part;
}

/** Remet en place une sauvegarde partielle : seuls les placements et prêts qu'elle contient sont remplacés. */
export function restorePart(state, part) {
  const organismes = new Set(Object.values(part.placements).map((p) => p.organisme));
  let next = structuredClone(state);
  for (const [id, p] of Object.entries(next.placements)) if (organismes.has(p.organisme)) next = removePlacement(next, id);
  Object.assign(next.placements, part.placements);
  Object.assign(next.profiles, part.profiles);
  for (const key of ['values', 'flows']) next[key] = [...next[key], ...part[key]].sort((a, b) => a.date.localeCompare(b.date));
  next.imports = [...(next.imports ?? []).filter((e) => !organismes.has(e.organisme)), ...(part.imports ?? [])].sort((a, b) => a.at.localeCompare(b.at));
  if (part.loans) next.loans = { ...next.loans, ...part.loans };
  return next;
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string';
const isDate = (v) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isRecord = (r) => isObject(r) && isText(r.id) && isDate(r.date);
// Délais des notifications, par type de placement : des mois entiers, de 1 à 18.
const isDelays = (d) => isObject(d) && !Object.hasOwn(d, '__proto__') && Object.values(d).every((m) => Number.isInteger(m) && m >= 1 && m <= MAX_MONTHS);
const isKind = (k) => ['versement', 'retrait', 'revenu'].includes(k);
const isPlacement = (p) => isObject(p) && isText(p.organisme) && isText(p.name) && (p.category === undefined || isText(p.category))
  && (p.taxes === undefined || ['', 'brut', 'net'].includes(p.taxes))
  && (p.details === undefined || isDetails(p.details));
// Détail d'un compte de prêts : des nombres, des mois et, pour Swaper, les opérations.
const isDetails = (d) => isObject(d) && Object.entries(d).every(([key, v]) => {
  if (key === 'date') return v === '' || isDate(v);
  if (key === 'months') return Array.isArray(v) && v.every((m) => isObject(m) && Object.entries(m)
    .every(([k, x]) => (k === 'month' ? /^\d{4}-\d{2}$/.test(x) : Number.isFinite(x))));
  if (key === 'operations') return Array.isArray(v) && v.every((o) => Array.isArray(o) && isDate(o[0]) && isText(o[1]) && isText(o[2]) && Number.isFinite(o[3]));
  return Number.isFinite(v);
});

// Prêt : des échéances [date, mensualité, capital, intérêts, assurance, restant dû].
const isLoan = (l) => isObject(l) && isText(l.name) && (l.organisme === undefined || isText(l.organisme)) && Array.isArray(l.schedule) && l.schedule.length > 0
  && l.schedule.every((r) => Array.isArray(r) && r.length === 6 && isDate(r[0]) && r.slice(1).every((x) => Number.isFinite(x)));

/** Une sauvegarde restaurée ou un envoi au serveur sont des données non fiables : tout est vérifié. */
export function isValidState(s) {
  return isObject(s) && s.version === 1
    && isObject(s.placements) && !Object.hasOwn(s.placements, '__proto__') && Object.values(s.placements).every(isPlacement)
    && Array.isArray(s.values) && s.values.every((r) => isRecord(r) && Number.isFinite(r.value))
    && Array.isArray(s.flows) && s.flows.every((r) => isRecord(r) && isKind(r.kind) && Number.isFinite(r.amount))
    && isObject(s.profiles) && !Object.hasOwn(s.profiles, '__proto__') && Object.values(s.profiles).every(isObject)
    && (s.loans === undefined || (isObject(s.loans) && !Object.hasOwn(s.loans, '__proto__') && Object.values(s.loans).every(isLoan)))
    && (s.delays === undefined || isDelays(s.delays))
    && (s.imports === undefined || (Array.isArray(s.imports) && s.imports.every((e) => isObject(e) && isText(e.file) && isText(e.at))));
}
