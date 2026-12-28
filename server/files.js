// Lecture et écriture des fichiers JSON du serveur.
import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';

/** Un fichier absent donne la valeur par défaut ; un fichier abîmé ne doit pas être pris pour un fichier vide. */
export async function readJson(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

/**
 * Écriture en une fois, lisible par le seul serveur. backup : garde la version précédente à côté.
 * Un contenu identique n'est pas réécrit : enregistrer un changement ne touche que les fichiers concernés.
 */
export async function writeJson(path, data, { backup = false } = {}) {
  const content = JSON.stringify(data);
  if (content === await readFile(path, 'utf8').catch(() => null)) return;
  await writeFile(`${path}.tmp`, content, { mode: 0o600 });
  if (backup) await copyFile(path, `${path}.precedent`).catch(() => {});
  await rename(`${path}.tmp`, path);
}
