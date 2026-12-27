import readExcelFile from 'read-excel-file/browser';
import './style.css';
import { isBienPreter, readBienPreter, ORGANISME as BIENPRETER } from './bienpreter.js';
import { extractRecords, headersOf, signatureOf, findHeaderRow } from './import.js';
import { decodeText, parseCsv } from './parse.js';
import { emptyState, isValidState, merge, removePlacement } from './store.js';
import { organismesOf, orgLink, renderView, setSearch } from './views.js';
import { PAGES, routeOf } from './router.js';
import { hideTip } from './charts.js';
import { askKnown, askProfile, askSheet, askValue } from './dialogs.js';
import { demoData } from './demo.js';
import { createRemote } from './remote.js';
import { esc } from './format.js';

const KEY = 'suivi-placements';
const $ = (id) => document.getElementById(id);

function loadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (isValidState(saved)) return saved;
  } catch { /* sauvegarde illisible : on repart de zéro */ }
  return emptyState();
}

// Version « serveur » (VPS) : les données sont sur le serveur. Sinon, dans le navigateur.
const remote = import.meta.env.MODE === 'server'
  ? createRemote((message, fresh) => { if (fresh) { state = fresh; render(); } notify(message); })
  : null;
let state = remote ? emptyState() : loadLocal();
let readOnly = !!remote; // le temps de connaître le rôle

function save(next) {
  state = next;
  if (remote) remote.save(next);
  else {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      notify('Impossible d’enregistrer dans ce navigateur (stockage plein ou bloqué). Faites une sauvegarde avant de fermer.');
    }
  }
  render();
}

function notify(message, undo) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `${esc(message)} ${undo ? '<button>Annuler cet import</button>' : ''}`;
  if (undo) card.querySelector('button').onclick = () => { card.remove(); undo(); };
  $('notice').replaceChildren(card);
}

const actions = {
  update(id, patch) {
    save({ ...state, placements: { ...state.placements, [id]: { ...state.placements[id], ...patch } } });
  },
  remove(id) {
    if (confirm('Supprimer ce placement et tout son historique ?')) save(removePlacement(state, id));
  },
};

let admin = false; // compte administrateur de la version serveur

function sidebar(route) {
  const item = (href, text, current) => `<a href="${href}" ${current ? 'aria-current="page"' : ''}>${esc(text)}</a>`;
  const page = (id) => item(`#/${id}`, PAGES[id], route.page === id);
  const organismes = organismesOf(state).map((o) => item(orgLink(o), o, route.page === 'organisme' && route.name === o)).join('');
  const account = remote ? `<div class="group">Compte</div>${admin ? item('/admin', 'Administration') : ''}${item('/compte', 'Mon mot de passe')}` : '';
  $('sidebar').innerHTML = `${page('accueil')}${page('comparaison')}${page('placements')}
    <div class="group">Organismes</div>${organismes || '<span class="muted">&nbsp;&nbsp;Aucun</span>'}
    ${readOnly ? '' : `<div class="group">Gestion</div>${page('import')}${page('donnees')}`}${account}`;
}

function render() {
  let route = routeOf(location.hash);
  if (readOnly && ['import', 'donnees'].includes(route.page)) route = { page: 'accueil' };
  const title = route.page === 'organisme' ? route.name : PAGES[route.page];
  $('title').textContent = title;
  $('crumbs').textContent = route.page === 'accueil' ? '' : `Accueil / ${route.page === 'organisme' ? 'Organismes / ' : ''}${title}`;
  document.title = `${title} — Mes placements`;
  sidebar(route);
  for (const id of ['import-button', 'manual']) $(id).hidden = readOnly;
  $('page-import').hidden = route.page !== 'import';
  $('page-donnees').hidden = route.page !== 'donnees';
  const view = $('view');
  view.hidden = ['import', 'donnees'].includes(route.page);
  if (!view.hidden) renderView(view, state, route, actions, readOnly);
}

async function readRows(file) {
  const buffer = await file.arrayBuffer();
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await readExcelFile(buffer, { worker: false });
    const index = sheets.length > 1 ? await askSheet(file.name, sheets.map((s) => s.sheet)) : 0;
    return index === null ? null : sheets[index].data;
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Ancien format .xls : ouvrez le fichier dans Excel et enregistrez-le en .xlsx ou en CSV.');
  return parseCsv(decodeText(buffer));
}

/** Formats déjà connus dont les en-têtes correspondent au fichier. */
function knownProfiles(rows) {
  return Object.values(state.profiles).filter((p) => signatureOf(headersOf(rows, p.headerRow)) === p.signature);
}

/** Vrai si le fichier désigne lui-même sans ambiguïté des placements déjà suivis. */
function isCertain(profile, result) {
  return profile.mapping.name >= 0 && [...result.values, ...result.flows].some((r) => state.placements[r.id]);
}

async function importFile(file) {
  const rows = await readRows(file);
  if (!rows) return;
  // Format reconnu d'office : aucune question à poser.
  if (isBienPreter(rows)) return apply(file, readBienPreter(rows), { organisme: BIENPRETER, category: 'Crowdlending' });
  const candidates = knownProfiles(rows);
  let profile = candidates[0];
  let date;
  let result = profile && extractRecords(rows, profile);
  // Plusieurs comptes peuvent exporter les mêmes colonnes : au moindre doute, on demande lequel.
  if (profile && (candidates.length > 1 || !isCertain(profile, result))) {
    const choice = await askKnown(file.name, candidates);
    if (choice === null) return;
    profile = candidates[choice];
    result = profile && extractRecords(rows, profile);
  }
  // Format inconnu, sans date, ou nouveau type d'opération : on demande.
  if (!result || profile.mapping.date < 0 || result.unknownTypes.length) {
    const answer = await askProfile(file.name, rows, profile);
    if (!answer) return;
    ({ profile, date } = answer);
    result = extractRecords(rows, profile, date);
  }
  apply(file, result, profile, `${profile.signature}#${profile.organisme}#${profile.fixedName ?? ''}`);
}

function apply(file, result, profile, profileKey) {
  if (!result.values.length && !result.flows.length) throw new Error('aucune donnée lisible dans ce fichier.');
  const before = state;
  const merged = merge(state, result, profile.category);
  if (profileKey) merged.state.profiles[profileKey] = profile;
  merged.state.imports.push({ file: file.name, organisme: profile.organisme, at: new Date().toISOString() });
  save(merged.state);
  remote?.upload(profile.organisme, file);
  notify(`${file.name} (${profile.organisme}) : ${merged.added} donnée(s) ajoutée(s), ${merged.updated} mise(s) à jour`
    + (result.skipped ? `, ${result.skipped} ligne(s) illisible(s) ignorée(s)` : '') + '.', () => save(before));
}

let queue = Promise.resolve();
// Un fichier déposé pendant qu'un autre attend une réponse passe à la suite.
function importFiles(files) {
  if (readOnly) return;
  queue = queue.then(() => importNow(files));
}

async function importNow(files) {
  for (const file of files) {
    try {
      await importFile(file);
    } catch (error) {
      notify(`${file.name} : ${error.message}`);
    }
  }
}

$('file').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; importFiles(files); };
const drop = $('drop');
window.addEventListener('dragover', (e) => { e.preventDefault(); if (!readOnly) drop.classList.add('over'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
window.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); });

const manualEntry = async () => {
  const entry = await askValue(Object.values(state.placements));
  if (!entry) return;
  const before = state;
  save(merge(state, entry, entry.category).state);
  notify(`Enregistré — ${entry.summary}`, () => save(before));
};

$('manual').onclick = manualEntry;
$('manual-2').onclick = manualEntry;

$('search').onsubmit = (e) => {
  e.preventDefault();
  setSearch(e.target.querySelector('input').value);
  if (routeOf(location.hash).page === 'placements') render();
  else location.hash = '#/placements';
};
$('menu').onclick = () => $('sidebar').classList.toggle('open');
window.addEventListener('hashchange', () => {
  $('sidebar').classList.remove('open');
  $('notice').replaceChildren();
  hideTip();
  render();
  window.scrollTo(0, 0);
});

$('backup').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
  link.download = `placements-${new Date().toLocaleDateString('sv-SE')}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
};

$('restore').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!isValidState(data)) throw new Error();
    if (!Object.keys(state.placements).length || confirm('Remplacer les données actuelles par cette sauvegarde ?')) save(data);
  } catch {
    notify('Ce fichier n’est pas une sauvegarde valide.');
  }
};

$('demo').onclick = () => {
  if (Object.keys(state.placements).length) { notify('Les données d’exemple ne s’ajoutent qu’à une application vide.'); return; }
  const { values, flows, categories } = demoData();
  const next = merge(state, { values, flows }, 'Autre').state;
  for (const [id, category] of Object.entries(categories)) next.placements[id].category = category;
  save(next);
  notify('Données fictives chargées. « Tout effacer » pour les retirer.');
};

$('reset').onclick = () => {
  if (confirm('Effacer toutes les données et les formats enregistrés ?')) { $('notice').replaceChildren(); save(emptyState()); }
};

let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; render(); }
});
if (remote) {
  document.getElementById('storage-note').textContent = 'Vos données sont enregistrées sur votre serveur, classées par organisme.';
  const logout = document.getElementById('logout');
  logout.hidden = false;
  logout.onclick = () => remote.logout();
  // Les commandes de modification n'apparaissent que pour un administrateur (le serveur vérifie aussi).
  render();
  Promise.all([remote.me(), remote.load()]).then(([me, loaded]) => {
    admin = me.role === 'admin';
    readOnly = !admin;
    $('who').textContent = readOnly ? `${me.user} (lecture seule)` : me.user;
    state = loaded;
    render();
  }, (error) => notify(`Chargement impossible : ${error.message}`));
} else render();
