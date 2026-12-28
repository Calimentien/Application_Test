import './style.css';
import './horloge.js';
import { bell, lastDataList, staleData } from './alerts.js';
import { hideTip } from './charts.js';
import { demoData } from './demo.js';
import { askValue } from './dialogs.js';
import { bindFolds, isOpen } from './fold.js';
import { esc } from './format.js';
import { menu } from './menu.js';
import { bindBackup, partChoices } from './backup.js';
import { holderOf, organismeCounts, organismesOf } from './banks.js';
import { placeOf } from './place.js';
import { bindRename } from './rename.js';
import { placementPath, routeOf } from './router.js';
import { setSearch } from './placementviews.js';
import { emptyState, merge, recordImport, removeLoan, removePlacement, setLoan, updatePlacement } from './store.js';
import { localStore, serverStore } from './stores.js';
import { renderView } from './views.js';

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
  update: (id, patch) => save(updatePlacement(state, id, patch)),
  bank(id, value) {
    const banque = value && value !== state.placements[id].organisme ? value : undefined;
    save(updatePlacement(state, id, { banque }));
    // La page d'un organisme ne contient plus ce placement : on le suit.
    if (routeOf(location.hash).page === 'organisme') location.hash = placementPath(id);
  },
  lender: (name, organisme) => save(setLoan(state, name, state.loans[name].schedule, organisme)),
  removeLoan: (name) => { if (confirm('Supprimer ce prêt et son échéancier ?')) save(removeLoan(state, name)); },
  remove: (id) => { if (confirm('Supprimer ce placement et tout son historique ?')) save(removePlacement(state, id)); },
};

function sidebar(current) {
  $('sidebar').innerHTML = `${menu({
    current, organismes: organismeCounts(state.placements), prets: state.loans ?? {}, canWrite: !readOnly,
    remote: !!store.remote, admin: role === 'admin', logout: '<button class="narrow" data-logout>Se déconnecter</button>', isOpen,
  })}
    <form class="narrow" role="search"><input type="search" placeholder="Rechercher un placement" aria-label="Rechercher un placement"></form>`;
  bindFolds($('sidebar'));
}

/** Les deux pages écrites dans index.html : seul ce qui dépend des données est rempli, quand on les ouvre. */
const FIXED = {
  import() {
    $('last-data').hidden = !organismesOf(state).length;
    $('last-data-list').innerHTML = lastDataList(state);
  },
  donnees() {
    $('part').hidden = !hasData();
    $('part-choice').innerHTML = partChoices(organismesOf(state), state.loans ?? {});
  },
};

function currentRoute() {
  const route = routeOf(location.hash);
  return readOnly && ['import', 'donnees', 'notifications'].includes(route.page) ? { page: 'accueil' } : route;
}

function render() {
  const route = currentRoute();
  const { title, trail, current } = placeOf(route, state);
  $('title').textContent = title;
  $('crumbs').textContent = route.page === 'accueil' ? '' : ['Accueil', ...trail, title].join(' / ');
  document.title = `${title} — Mes placements`;
  sidebar(current);
  $('alerts').innerHTML = bell(staleData(state));
  for (const id of ['import-button', 'manual']) $(id).hidden = readOnly;
  for (const page of Object.keys(FIXED)) $(`page-${page}`).hidden = route.page !== page;
  const view = $('view');
  const fixed = FIXED[route.page];
  view.hidden = !!fixed;
  if (fixed) { view.replaceChildren(); fixed(); } else renderView(view, { state, route, actions, readOnly });
}

/* ---------- Import et saisie ---------- */

/** Le lecteur de fichiers (40 % du code de l'application) n'est chargé qu'au premier import. */
const importer = () => import('./importer.js').catch(() => {
  throw new Error('l’application a été mise à jour : rechargez la page, puis réessayez.');
});

function saveLoan({ name, schedule, organisme }, file) {
  const next = recordImport(setLoan(state, name, schedule, organisme), [file.name], 'Prêts');
  saveWithUndo(next, `${file.name} : ${schedule.length} échéances enregistrées pour « ${name} » (page Prêts).`);
  store.upload('Prêts', file);
}

function savePlacements({ result, organisme, category, profile, key }, files) {
  if (!result.values.length && !result.flows.length) throw new Error('aucune donnée lisible dans ce fichier.');
  const { state: merged, added, updated } = merge(state, result, category);
  const names = files.map((f) => f.name);
  const skipped = result.skipped ? `, ${result.skipped} ligne(s) illisible(s) ignorée(s)` : '';
  saveWithUndo(recordImport(merged, names, organisme, { key, profile }),
    `${names.join(' + ')} (${organisme}) : ${added} donnée(s) ajoutée(s), ${updated} mise(s) à jour${skipped}.`);
  for (const f of files) store.upload(organisme, f);
}

async function importFile(file, batch) {
  const { readImport } = await importer();
  const read = await readImport(file, state, batch);
  if (read?.loan) saveLoan(read.loan, file);
  else if (read) savePlacements(read, read.files ?? [file]);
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

bindBackup({ state: () => state, save, saveWithUndo, notify, hasData });
bindRename({ state: () => state, canRename: () => !readOnly, save: saveWithUndo });

$('demo').onclick = () => {
  if (hasData()) { notify('Les données d’exemple ne s’ajoutent qu’à une application vide.'); return; }
  const { values, flows, categories } = demoData();
  const { state: next } = merge(state, { values, flows }, 'Autre');
  save(Object.entries(categories).reduce((s, [id, category]) => updatePlacement(s, id, { category }), next));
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
// Les graphiques sont dessinés à la largeur de la fenêtre : on les refait une fois qu'elle a fini de changer.
let lastWidth = window.innerWidth;
let resizing;
window.addEventListener('resize', () => {
  if (window.innerWidth === lastWidth) return;
  lastWidth = window.innerWidth;
  clearTimeout(resizing);
  resizing = setTimeout(render, 120);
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
