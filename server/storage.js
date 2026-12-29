// Les données sont rangées par organisme : <data>/organismes/<dossier>/{donnees.json, fichiers/}
import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { byDate, byMoment } from '../src/dates.js';
import { readJson, writeJson } from './files.js';

/** Nom de dossier sûr et unique, quel que soit le nom saisi. */
export function folderOf(organisme) {
  const slug = String(organisme).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'organisme';
  return `${slug}-${createHash('sha256').update(String(organisme)).digest('hex').slice(0, 6)}`;
}

/** Découpe l'état de l'application en un paquet par organisme. */
export function split(state) {
  const parts = new Map();
  const partOf = (organisme) => {
    if (!parts.has(organisme)) parts.set(organisme, { organisme, placements: {}, values: [], flows: [], profiles: {}, imports: [] });
    return parts.get(organisme);
  };
  for (const [id, p] of Object.entries(state.placements)) partOf(p.organisme).placements[id] = p;
  for (const key of ['values', 'flows']) {
    for (const r of state[key]) if (Object.hasOwn(state.placements, r.id)) partOf(state.placements[r.id].organisme)[key].push(r);
  }
  for (const [key, profile] of Object.entries(state.profiles)) partOf(profile.organisme).profiles[key] = profile;
  for (const entry of state.imports ?? []) if (entry.organisme) partOf(entry.organisme).imports.push(entry);
  return parts;
}

export function createStorage(root) {
  const base = join(root, 'organismes');
  const folders = async () => {
    await mkdir(base, { recursive: true });
    return (await readdir(base, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  };
  const revisionPath = join(root, 'revision.json');
  const loansPath = join(root, 'prets.json'); // les prêts ne relèvent d'aucun organisme de placement
  const delaysPath = join(root, 'delais.json'); // réglage des notifications, par type de placement
  const linksPath = join(root, 'sites.json'); // site Internet de chaque organisme
  const dataPath = (folder) => join(base, folder, 'donnees.json');
  const revision = () => readJson(revisionPath, 0);
  /** Un fichier facultatif : absent de l'état quand il est vide. */
  const optional = async (key, path) => {
    const content = await readJson(path, {});
    return Object.keys(content).length ? { [key]: content } : {};
  };

  return {
    /** Change à chaque enregistrement : dit si l'état lu est encore le bon, sans tout relire. */
    revision,

    async load() {
      const parts = (await Promise.all((await folders()).map((folder) => readJson(dataPath(folder), null)))).filter(Boolean);
      const all = (key) => parts.flatMap((part) => part[key]);
      const together = (key) => Object.assign({}, ...parts.map((part) => part[key]));
      const state = {
        version: 1, placements: together('placements'), values: all('values').sort(byDate), flows: all('flows').sort(byDate),
        profiles: together('profiles'), imports: all('imports').sort(byMoment),
        ...(await optional('loans', loansPath)), ...(await optional('delays', delaysPath)),
        ...(await optional('links', linksPath)),
      };
      return { state, revision: await revision() };
    },

    async save(state) {
      const parts = split(state);
      const kept = new Set();
      for (const [organisme, part] of parts) {
        const folder = folderOf(organisme);
        kept.add(folder);
        await mkdir(join(base, folder), { recursive: true });
        await writeJson(dataPath(folder), part, { backup: true });
      }
      // Organisme supprimé : ses données sont mises de côté, les fichiers reçus sont conservés.
      for (const folder of await folders()) {
        if (kept.has(folder)) continue;
        const path = dataPath(folder);
        await rename(path, `${path}.precedent`).catch((e) => { if (e.code !== 'ENOENT') throw e; });
      }
      await writeJson(loansPath, state.loans ?? {}, { backup: true });
      await writeJson(delaysPath, state.delays ?? {}, { backup: true });
      await writeJson(linksPath, state.links ?? {}, { backup: true });
      const next = (await revision()) + 1;
      await writeJson(revisionPath, next, { backup: true });
      return next;
    },

    /** Archive le fichier original envoyé pour un organisme. */
    async addFile(organisme, name, content) {
      const dir = join(base, folderOf(organisme), 'fichiers');
      await mkdir(dir, { recursive: true });
      const safe = name.replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/^\.+/, '').slice(-100) || 'fichier';
      const file = `${new Date().toISOString().replace(/[:.]/g, '-')}_${safe}`;
      await writeFile(join(dir, file), content, { mode: 0o600 });
      return file;
    },
  };
}
