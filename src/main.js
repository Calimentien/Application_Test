import './style.css';
import { bell, staleData } from './alerts.js';
import { renderAlertSettings } from './alertview.js';
import { hideTip } from './charts.js';
import { demoData } from './demo.js';
import { askValue } from './dialogs.js';
import { toCsv } from './export.js';
import { bindFolds, isOpen } from './fold.js';
import { esc, todayIso } from './format.js';
import { menu } from './menu.js';
import { readImport } from './importer.js';
import { bankOf } from './banks.js';
import { renderBank, renderLoans } from './loanviews.js';
import { PAGES, bankPath, orgPath, routeOf } from './router.js';
import { setSearch } from './placementviews.js';
import { emptyState, extract, isValidState, merge, removeLoan, removePlacement, restorePart, setLoan } from './store.js';
import { localStore, serverStore } from './stores.js';
import { lastDataList, organismesOf, renderView } from './views.js';

const $ = (id) => document.getElementById(id);
const hasData = () => Object.keys(state.placements).length > 0 || Object.keys(state.loans ?? {}).length > 0;

// Version « serveur » (VPS) : les données sont sur le serveur. Sinon, dans le navigateur.
const store = (import.meta.env.MODE === 'server' ? serverStore : localStore)((message, fresh) => {
  if (fresh) { state = fresh; render(); }
  notify(message);
});
let { state } = store;
let role = store.remote ? null : 'admin'; // inconnu tant que le serveur n'a pas répondu
let readOnly = !role;

function save(next) {
  state = next;
  store.save(next);
  render();
}

function notify(message, undo) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `${esc(message)} ${undo ? '<button>Annuler</button>' : ''}`;
  if (undo) card.querySelector('button').onclick = () => { card.remove(); undo(); };
  $('notice').replaceChildren(card);
}

/** Enregistre un changement en proposant de revenir en arrière. */
function saveWithUndo(next, message) {
  const before = state;
  save(next);
  notify(message, () => save(before));
}

const actions = {
  delay: (type, months) => save({ ...state, delays: { ...state.delays, [type]: months } }),
  update: (id, patch) => save({ ...state, placements: { ...state.placements, [id]: { ...state.placements[id], ...patch } } }),
  lender: (name, organisme) => save(setLoan(state, name, state.loans[name].schedule, organisme)),
  removeLoan: (name) => { if (confirm('Supprimer ce prêt et son échéancier ?')) save(removeLoan(state, name)); },
  remove: (id) => { if (confirm('Supprimer ce placement et tout son historique ?')) save(removePlacement(state, id)); },
};

function sidebar(route) {
  // Dans le menu, un prêt est rangé sous sa banque.
  const loan = route.page === 'prets' && state.loans?.[route.name];
  const current = loan ? bankPath(bankOf(loan)) : route.name ? (route.page === 'banque' ? bankPath : orgPath)(route.name) : `#/${route.page}`;
  $('sidebar').innerHTML = `${menu({
    current, organismes: organismesOf(state), prets: state.loans ?? {}, canWrite: !readOnly,
    remote: !!store.remote, admin: role === 'admin', logout: '<button class="narrow" data-logout>Se déconnecter</button>', isOpen,
  })}
    <form class="narrow" role="search"><input type="search" placeholder="Rechercher un placement" aria-label="Rechercher un placement"></form>`;
  bindFolds($('sidebar'));
}

function render() {
  let route = routeOf(location.hash);
  if (readOnly && ['import', 'donnees', 'notifications'].includes(route.page)) route = { page: 'accueil' };
  const title = route.name ?? PAGES[route.page];
  $('title').textContent = title;
  $('crumbs').textContent = route.page === 'accueil' ? '' : `Accueil / ${route.page === 'organisme' ? 'Placements / ' : route.name ? 'Prêts / ' : ''}${route.page === 'prets' && state.loans?.[title] ? `${bankOf(state.loans[title])} / ` : ''}${title}`;
  document.title = `${title} — Mes placements`;
  sidebar(route);
  $('alerts').innerHTML = bell(staleData(state));
  for (const id of ['import-button', 'manual']) $(id).hidden = readOnly;
  for (const id of ['import', 'donnees']) $(`page-${id}`).hidden = route.page !== id;
  $('last-data').hidden = !organismesOf(state).length;
  $('last-data-list').innerHTML = lastDataList(state);
  const choices = (title, kind, names) => (names.length ? `<optgroup label="${title}">${names.map((n) => `<option value="${esc(`${kind}:${n}`)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
  $('part').hidden = !hasData();
  $('part-choice').innerHTML = choices('Placements', 'organisme', organismesOf(state)) + choices('Prêts', 'loan', Object.keys(state.loans ?? {}));
  const view = $('view');
  view.hidden = ['import', 'donnees'].includes(route.page);
  if (route.page === 'prets') renderLoans(view, state, route.name, actions, readOnly);
  else if (route.page === 'banque') renderBank(view, state, route.name);
  else if (route.page === 'notifications') renderAlertSettings(view, state, actions.delay);
  else if (!view.hidden) renderView(view, state, route, actions, readOnly);
  if (route.page === 'prets') bindFolds(view);
}

/* ---------- Import et saisie ---------- */

async function importFile(file, batch) {
  const read = await readImport(file, state, batch);
  if (!read) return;
  if (read.loan) {
    const { name, schedule, organisme } = read.loan;
    const next = setLoan(state, name, schedule, organisme);
    (next.imports ??= []).push({ file: file.name, organisme: 'Prêts', at: new Date().toISOString() });
    saveWithUndo(next, `${file.name} : ${schedule.length} échéances enregistrées pour « ${name} » (page Prêts).`);
    store.upload('Prêts', file);
    return;
  }
  const { result, organisme, category, profile, key, files = [file] } = read;
  const names = files.map((f) => f.name).join(' + ');
  if (!result.values.length && !result.flows.length) throw new Error('aucune donnée lisible dans ce fichier.');
  const merged = merge(state, result, category);
  if (key) merged.state.profiles[key] = profile;
  for (const f of files) merged.state.imports.push({ file: f.name, organisme, at: new Date().toISOString() });
  saveWithUndo(merged.state, `${names} (${organisme}) : ${merged.added} donnée(s) ajoutée(s), ${merged.updated} mise(s) à jour`
    + (result.skipped ? `, ${result.skipped} ligne(s) illisible(s) ignorée(s)` : '') + '.');
  for (const f of files) store.upload(organisme, f);
}

let queue = Promise.resolve();
// Un fichier déposé pendant qu'un autre attend une réponse passe à la suite.
function importFiles(files) {
  if (readOnly) return;
  const batch = [...files]; // les fichiers encore à traiter : un import en deux fichiers en retire deux
  for (const file of files) {
    queue = queue.then(() => (batch.includes(file) ? importFile(batch.splice(batch.indexOf(file), 1)[0], batch) : null))
      .catch((error) => notify(`${file.name} : ${error.message}`));
  }
}

async function manualEntry() {
  const entry = await askValue(Object.values(state.placements));
  if (entry) saveWithUndo(merge(state, entry, entry.category).state, `Enregistré — ${entry.summary}`);
}

/** Vide le champ pour que le même fichier puisse être choisi à nouveau. */
const onFiles = (id, handle) => { $(id).onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; handle(files); }; };
onFiles('file', importFiles);
$('manual').onclick = manualEntry;
$('manual-2').onclick = manualEntry;

const over = (on) => $('drop').classList.toggle('over', on);
window.addEventListener('dragover', (e) => { e.preventDefault(); if (!readOnly) over(true); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) over(false); });
window.addEventListener('drop', (e) => { e.preventDefault(); over(false); importFiles([...e.dataTransfer.files]); });

/* ---------- Page « Exporter / Restaurer » ---------- */

function download(data, name, format = 'json') {
  const link = document.createElement('a');
  const content = format === 'csv' ? toCsv(data) : JSON.stringify(data);
  link.href = URL.createObjectURL(new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }));
  link.download = `${name}-${todayIso()}.${format}`;
  link.click();
  URL.revokeObjectURL(link.href);
}

$('backup').onclick = () => download(state, 'placements');
$('backup-part').onclick = () => {
  const [kind, ...rest] = $('part-choice').value.split(':');
  const name = rest.join(':');
  download(extract(state, { [kind]: name }), `${kind === 'loan' ? 'pret' : 'placement'}-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')}`, $('part-format').value);
};

onFiles('restore', async ([file]) => {
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!isValidState(data)) throw new Error();
    if (data.partial) {
      const names = [...organismesOf(data), ...Object.keys(data.loans ?? {})];
      const existing = names.filter((n) => organismesOf(state).includes(n) || Object.hasOwn(state.loans ?? {}, n));
      if (!existing.length || confirm(`Remplacer les données de ${existing.join(', ')} par cette sauvegarde ?`)) {
        saveWithUndo(restorePart(state, data), `Restauré : ${names.join(', ')}.`);
      }
      return;
    }
    if (!hasData() || confirm('Remplacer les données actuelles par cette sauvegarde ?')) save(data);
  } catch {
    notify('Ce fichier n’est pas une sauvegarde valide.');
  }
});

$('demo').onclick = () => {
  if (hasData()) { notify('Les données d’exemple ne s’ajoutent qu’à une application vide.'); return; }
  const { values, flows, categories } = demoData();
  const next = merge(state, { values, flows }, 'Autre').state;
  for (const [id, category] of Object.entries(categories)) next.placements[id].category = category;
  save(next);
  notify('Données fictives chargées. « Tout effacer » pour les retirer.');
};

$('reset').onclick = () => {
  if (confirm('Effacer toutes les données et les formats enregistrés ?')) { $('notice').replaceChildren(); save(emptyState()); }
};

/* ---------- Navigation ---------- */

// Recherche de la barre du haut, ou du menu sur téléphone.
function search(e) {
  e.preventDefault();
  setSearch(e.target.querySelector('input').value);
  if (routeOf(location.hash).page === 'placements') render();
  else location.hash = '#/placements';
}
$('search').onsubmit = search;
$('sidebar').addEventListener('submit', search);
$('menu').onclick = () => $('sidebar').classList.toggle('open');
// La liste des notifications se referme quand on clique ailleurs, ou avec Échap.
const closeAlerts = (e) => { const open = $('alerts').querySelector('details[open]'); if (open && (e.type === 'keydown' || !open.contains(e.target))) open.open = false; };
document.addEventListener('click', closeAlerts);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAlerts(e); });
window.addEventListener('hashchange', () => {
  $('sidebar').classList.remove('open');
  $('notice').replaceChildren();
  hideTip();
  render();
  window.scrollTo(0, 0);
});
let lastWidth = window.innerWidth;
window.addEventListener('resize', () => {
  if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; render(); }
});

render();
if (import.meta.env.MODE === 'server') import('./veille.js'); // déconnexion après inactivité
if (store.remote) {
  $('storage-note').textContent = 'Vos données sont enregistrées sur votre serveur, classées par organisme.';
  $('logout').hidden = false;
  $('logout').onclick = () => store.logout();
  $('sidebar').addEventListener('click', (e) => { if (e.target.matches('[data-logout]')) store.logout(); });
  // Les commandes de modification n'apparaissent que pour un administrateur (le serveur vérifie aussi).
  store.open().then(([me, loaded]) => {
    ({ role } = me);
    readOnly = role !== 'admin';
    $('who').textContent = readOnly ? `${me.user} (lecture seule)` : me.user;
    state = loaded;
    render();
  }, (error) => notify(`Chargement impossible : ${error.message}`));
}
