// Échanges avec le serveur (version VPS).

export function createRemote(onProblem) {
  let revision = 0;
  let loaded = false;
  let generation = 0; // change quand les modifications en attente deviennent caduques
  let queue = Promise.resolve();

  async function call(path, options = {}) {
    const response = await fetch(path, { ...options, headers: { 'X-App': 'placements', ...options.headers } });
    if (response.status === 401) location.assign('/login');
    return response;
  }

  async function load() {
    const response = await call('/api/state');
    if (!response.ok) throw new Error(`le serveur a répondu ${response.status}`);
    const data = await response.json();
    revision = data.revision;
    loaded = true;
    return data.state;
  }

  return {
    load,
    async me() {
      const response = await call('/api/me');
      if (!response.ok) throw new Error(`le serveur a répondu ${response.status}`);
      return response.json();
    },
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
