// État de l'application et fusion des imports (sans doublons).
// Un état n'est jamais modifié : chaque fonction en renvoie un nouveau, qui partage avec l'ancien tout ce qui n'a pas
// changé. « Annuler » ne coûte donc presque pas de mémoire, et les calculs déjà faits restent valables (memo).
import { holderOf, loanKey } from './banks.js';
import { byDate, byMoment } from './dates.js';

export const emptyState = () => ({ version: 1, placements: {}, values: [], flows: [], profiles: {}, imports: [] });

const without = (object, key) => Object.fromEntries(Object.entries(object ?? {}).filter(([k]) => k !== key));
const pick = (object, keep) => Object.fromEntries(Object.entries(object).filter(([, item]) => keep(item)));

function addPlacements(placements, records, category) {
  const next = { ...placements };
  for (const { id, organisme, name } of records) next[id] ??= { id, organisme, name, category };
  return next;
}

const valueKey = (v) => `${v.id}|${v.date}`;

/** Une valeur par placement et par date : la plus récemment importée l'emporte. */
function mergeValues(known, incoming) {
  const all = new Map(known.map((v) => [valueKey(v), v]));
  let added = 0;
  let updated = 0;
  for (const { id, date, value } of incoming) {
    const key = valueKey({ id, date });
    const before = all.get(key);
    if (before?.value === value) continue;
    all.set(key, { id, date, value });
    if (before) updated++;
    else added++;
  }
  return { values: [...all.values()].sort(byDate), added, updated };
}

const flowKey = (f) => `${f.id}|${f.date}|${f.kind}|${f.amount.toFixed(2)}`;

/** Deux opérations identiques dans un même fichier sont légitimes : on compare les nombres d'occurrences. */
function newFlows(known, incoming) {
  const left = new Map();
  for (const f of known) left.set(flowKey(f), (left.get(flowKey(f)) ?? 0) + 1);
  return incoming.filter((f) => {
    const count = left.get(flowKey(f)) ?? 0;
    if (count > 0) left.set(flowKey(f), count - 1);
    return count === 0;
  }).map(({ id, date, kind, amount }) => ({ id, date, kind, amount }));
}

/** Fusionne un import. Les exports qui se chevauchent ne créent pas de doublons. */
export function merge(state, { values, flows, details = {} }, category) {
  const placements = addPlacements(state.placements, [...values, ...flows], category);
  let known = state.values;
  let movements = state.flows;
  // Détail propre à un organisme : on garde celui de l'export le plus récent.
  for (const [id, detail] of Object.entries(details)) {
    if (!placements[id] || (!detail.rewrites && placements[id].details?.date > detail.date)) continue;
    placements[id] = { ...placements[id], details: detail };
    if (!detail.rewrites) continue;
    const dates = new Set(values.filter((v) => v.id === id).map((v) => v.date));
    known = known.filter((v) => v.id !== id || dates.has(v.date));
    const moves = new Set(flows.filter((f) => f.id === id).map(flowKey));
    movements = movements.filter((f) => f.id !== id || moves.has(flowKey(f)));
  }
  const merged = mergeValues(known, values);
  const added = newFlows(movements, flows);
  return {
    state: { ...state, placements, values: merged.values, flows: [...movements, ...added].sort(byDate) },
    added: merged.added + added.length,
    updated: merged.updated,
  };
}

/** Garde la trace des fichiers importés et, pour un format décrit à la main, sa description. */
export function recordImport(state, files, organisme, { key, profile } = {}) {
  const at = new Date().toISOString();
  return {
    ...state,
    imports: [...(state.imports ?? []), ...files.map((file) => ({ file, organisme, at }))],
    ...(key && { profiles: { ...state.profiles, [key]: profile } }),
  };
}

export const updatePlacement = (state, id, patch) => (
  { ...state, placements: { ...state.placements, [id]: { ...state.placements[id], ...patch } } });

/** Retire les placements choisis, avec leur historique. */
function removePlacements(state, removed) {
  const placements = pick(state.placements, (p) => !removed(p));
  const kept = (r) => !state.placements[r.id] || Object.hasOwn(placements, r.id);
  return { ...state, placements, values: state.values.filter(kept), flows: state.flows.filter(kept) };
}
export const removePlacement = (state, id) => removePlacements(state, (p) => p === state.placements[id]);

/** Un nouvel échéancier du même nom remplace l'ancien ; sans organisme indiqué, on garde le précédent. */
export function setLoan(state, name, schedule, organisme) {
  const key = loanKey(state.loans, name);
  const { libelle, organisme: previous } = state.loans?.[key] ?? {};
  const bank = organisme ?? previous;
  const loan = { name: key, ...(libelle && { libelle }), ...(bank && { organisme: bank }), schedule };
  return { ...state, loans: { ...state.loans, [key]: loan } };
}

/** Change le nom affiché d'un placement (kind : « placement ») ou d'un prêt ; vide, on revient à celui des fichiers. */
export function renameItem(state, kind, key, libelle) {
  const list = kind === 'placement' ? 'placements' : 'loans';
  const item = { ...without(state[list][key], 'libelle'), ...(libelle && { libelle }) };
  return { ...state, [list]: { ...state[list], [key]: item } };
}

/** Le site Internet d'un organisme ; vide, on le retire. */
export function setSite(state, organisme, url) {
  return { ...state, links: { ...without(state.links, organisme), ...(url && { [organisme]: url }) } };
}

export const removeLoan = (state, name) => ({ ...state, loans: without(state.loans, name) });

/** Sauvegarde d'un seul placement (un organisme) ou d'un seul prêt. « partial » : à restaurer sans toucher au reste. */
export function extract(state, { organisme, loan }) {
  const part = { ...emptyState(), partial: true };
  /** Les adresses des sites des organismes emportés. */
  const sites = (names) => {
    const own = Object.fromEntries(Object.entries(state.links ?? {}).filter(([name]) => names.includes(name)));
    return Object.keys(own).length ? { links: own } : {};
  };
  if (loan !== undefined) return { ...part, loans: { [loan]: state.loans[loan] }, ...sites([state.loans[loan].organisme]) };
  const placements = pick(state.placements, (p) => holderOf(p) === organisme);
  const kept = (r) => Object.hasOwn(placements, r.id);
  // Formats et fichiers importés suivent l'organisme qui a fourni les données.
  const sources = new Set(Object.values(placements).map((p) => p.organisme));
  const own = (item) => sources.has(item.organisme);
  return {
    ...part, ...sites(Object.values(placements).map(holderOf)), placements, values: state.values.filter(kept), flows: state.flows.filter(kept),
    profiles: pick(state.profiles, own), imports: (state.imports ?? []).filter(own),
  };
}

/** Remet en place une sauvegarde partielle : seuls les placements et prêts qu'elle contient sont remplacés. */
export function restorePart(state, part) {
  const restored = Object.entries(part.placements);
  const organismes = new Set(restored.map(([, p]) => p.organisme));
  const holders = new Set(restored.map(([, p]) => holderOf(p)));
  // Un placement qui a changé de banque depuis la sauvegarde est remplacé lui aussi.
  const rest = removePlacements(state, (p) => holders.has(holderOf(p)) || restored.some(([id]) => state.placements[id] === p));
  const imports = (state.imports ?? []).filter((e) => !organismes.has(e.organisme));
  return {
    ...rest,
    placements: { ...rest.placements, ...part.placements },
    profiles: { ...rest.profiles, ...part.profiles },
    values: [...rest.values, ...part.values].sort(byDate),
    flows: [...rest.flows, ...part.flows].sort(byDate),
    imports: [...imports, ...(part.imports ?? [])].sort(byMoment),
    ...(part.loans && { loans: { ...rest.loans, ...part.loans } }),
    ...(part.links && { links: { ...rest.links, ...part.links } }),
  };
}
