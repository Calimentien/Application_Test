// Les données sont rangées par organisme : <data>/organismes/<dossier>/{donnees.json, fichiers/}
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Nom de dossier sûr et unique, quel que soit le nom saisi. */
export function folderOf(organisme) {
  const slug = String(organisme).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'organisme';
  return `${slug}-${createHash('sha256').update(String(organisme)).digest('hex').slice(0, 6)}`;
}

const readJson = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error; // un fichier abîmé ne doit pas être pris pour un fichier vide
  }
};

async function writeJson(path, data) {
  await writeFile(`${path}.tmp`, JSON.stringify(data, null, 1), { mode: 0o600 });
  await copyFile(path, `${path}.precedent`).catch(() => {});
  await rename(`${path}.tmp`, path);
}

/** Découpe l'état de l'application en un paquet par organisme. */
export function split(state) {
  const parts = new Map();
  const part = (organisme) => {
    if (!parts.has(organisme)) parts.set(organisme, { organisme, placements: {}, values: [], flows: [], profiles: {}, imports: [] });
    return parts.get(organisme);
  };
  const owner = new Map();
  for (const [id, p] of Object.entries(state.placements)) {
    part(p.organisme).placements[id] = p;
    owner.set(id, p.organisme);
  }
  for (const key of ['values', 'flows']) {
    for (const r of state[key]) if (owner.has(r.id)) part(owner.get(r.id))[key].push(r);
  }
  for (const [key, profile] of Object.entries(state.profiles)) part(profile.organisme).profiles[key] = profile;
  for (const entry of state.imports ?? []) if (entry.organisme) part(entry.organisme).imports.push(entry);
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

  return {
    async load() {
      const state = { version: 1, placements: {}, values: [], flows: [], profiles: {}, imports: [] };
      for (const folder of await folders()) {
        const part = await readJson(join(base, folder, 'donnees.json'), null);
        if (!part) continue;
        Object.assign(state.placements, part.placements);
        Object.assign(state.profiles, part.profiles);
        state.values.push(...part.values);
        state.flows.push(...part.flows);
        state.imports.push(...part.imports);
      }
      const loans = await readJson(loansPath, {});
      if (Object.keys(loans).length) state.loans = loans;
      state.values.sort((a, b) => a.date.localeCompare(b.date));
      state.flows.sort((a, b) => a.date.localeCompare(b.date));
      state.imports.sort((a, b) => a.at.localeCompare(b.at));
      return { state, revision: await readJson(revisionPath, 0) };
    },

    async save(state) {
      const parts = split(state);
      const kept = new Set();
      for (const [organisme, part] of parts) {
        const folder = folderOf(organisme);
        kept.add(folder);
        await mkdir(join(base, folder), { recursive: true });
        await writeJson(join(base, folder, 'donnees.json'), part);
      }
      // Organisme supprimé : ses données sont mises de côté, les fichiers reçus sont conservés.
      for (const folder of await folders()) {
        if (kept.has(folder)) continue;
        const path = join(base, folder, 'donnees.json');
        await rename(path, `${path}.precedent`).catch((e) => { if (e.code !== 'ENOENT') throw e; });
      }
      await writeJson(loansPath, state.loans ?? {});
      const revision = (await readJson(revisionPath, 0)) + 1;
      await writeJson(revisionPath, revision);
      return revision;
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
