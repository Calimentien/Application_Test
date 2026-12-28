// Où vivent les données : dans le navigateur ou sur le serveur (VPS). Même interface des deux côtés.
import { emptyState } from './store.js';
import { isValidState } from './validate.js';

const KEY = 'suivi-placements';

export function localStore(onProblem) {
  let state = emptyState();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (isValidState(saved)) state = saved;
  } catch { /* sauvegarde illisible : on repart de zéro */ }
  return {
    state,
    save(next) {
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        onProblem('Impossible d’enregistrer dans ce navigateur (stockage plein ou bloqué). Faites une sauvegarde avant de fermer.');
      }
    },
    upload() {},
  };
}

export function serverStore(onProblem) {
  let revision = 0;
  let loaded = false;
  let generation = 0; // change quand les modifications en attente deviennent caduques
  let queue = Promise.resolve();

  async function call(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { 'X-App': 'placements', ...options.headers } });
    if (response.status === 401) location.assign('/login');
    return response;
  }
  async function ask(path, options) {
    const response = await call(path, options);
    if (!response.ok) throw new Error(`le serveur a répondu ${response.status}`);
    return response.json();
  }
  async function load() {
    const data = await ask('/api/state');
    revision = data.revision;
    loaded = true;
    return data.state;
  }

  return {
    remote: true,
    state: emptyState(),
    open: () => Promise.all([ask('/api/me'), load()]),
    save(state) {
      // Sans chargement réussi, enregistrer écraserait les données du serveur.
      if (!loaded) { onProblem('Données du serveur non chargées : rechargez la page avant toute modification.'); return; }
      const mine = generation;
      queue = queue.then(async () => {
        if (mine !== generation) return;
        const response = await call('/api/state', { method: 'PUT', body: JSON.stringify({ revision, state }) });
        if (response.status === 409) {
          generation++;
          onProblem('Les données ont changé dans un autre onglet : elles ont été rechargées, refaites votre dernière action.', await load());
        } else if (!response.ok) throw new Error(`le serveur a répondu ${response.status}`);
        else revision = (await response.json()).revision;
      }).catch((error) => onProblem(`Enregistrement impossible (${error.message}). Rechargez la page avant de continuer.`));
    },
    async upload(organisme, file) {
      const query = new URLSearchParams({ organisme, name: file.name });
      const response = await call(`/api/files?${query}`, { method: 'POST', body: file }).catch(() => null);
      if (!response?.ok) onProblem(`Le fichier ${file.name} n’a pas pu être archivé sur le serveur.`);
    },
    async logout() {
      await queue;
      await call('/api/logout', { method: 'POST' });
      location.assign('/login');
    },
  };
}
