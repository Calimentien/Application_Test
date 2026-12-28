// Journal des événements de sécurité : sur la console (« docker compose logs app ») et dans deux fichiers pour la page
// « Activités », car les journaux de Docker sont perdus à chaque mise à jour. Jamais de mot de passe ni de saisie libre.
import { join } from 'node:path';
import { readJson, writeJson } from './files.js';

export const REFUSED = 'connexion refusée';
export const BLOCKED = 'connexion bloquée';
export const isFailure = ({ event }) => event === REFUSED || event === BLOCKED;

// N'importe qui peut provoquer des échecs : rangés à part, ils ne chassent jamais les événements importants.
export const EVENTS_MAX = 1000;
export const FAILURES_MAX = 500;

export function createJournal(root) {
  const eventsPath = join(root, 'journal.json');
  const failuresPath = join(root, 'essais.json');
  const readAll = async () => [...await readJson(failuresPath, []), ...await readJson(eventsPath, [])];
  let queue = Promise.resolve();

  async function add(entry) {
    // Tout est relu puis réparti : les échecs d'un ancien journal unique passent ainsi dans leur fichier.
    const entries = [...await readAll(), entry];
    await writeJson(failuresPath, entries.filter(isFailure).slice(-FAILURES_MAX));
    await writeJson(eventsPath, entries.filter((e) => !isFailure(e)).slice(-EVENTS_MAX));
  }

  return {
    record(event, details, keep = true) {
      const at = new Date().toISOString();
      console.log(`[securite] ${at} ${event} ${JSON.stringify(details)}`);
      // Un journal impossible à écrire ne doit pas empêcher de se connecter.
      if (keep) queue = queue.then(() => add({ at, event, ...details })).catch((error) => console.error(`[securite] journal non enregistré : ${error.message}`));
      return queue;
    },
    /** Tous les événements conservés, du plus récent au plus ancien ; à égalité, l'événement important d'abord. */
    list: async () => (await readAll()).reverse().sort((a, b) => b.at.localeCompare(a.at)),
  };
}
