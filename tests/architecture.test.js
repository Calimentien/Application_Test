// Contrôles continus de l'architecture, pour que l'application reste facile à faire évoluer.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MAX_LINES = 250;

const files = ['src', 'server'].flatMap((dir) => readdirSync(join(ROOT, dir), { recursive: true })
  .filter((name) => /\.(js|css)$/.test(name)).map((name) => join(dir, name).replaceAll('\\', '/')));
const read = (file) => readFileSync(join(ROOT, file), 'utf8');

/** Modules du projet importés par un fichier, y compris par import() et ré-export. */
const imports = (file) => [...read(file).matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g)]
  .map(([, path]) => relative(ROOT, resolve(ROOT, dirname(file), path)).replaceAll('\\', '/'));
const graph = new Map(files.filter((f) => f.endsWith('.js')).map((f) => [f, imports(f)]));

describe('architecture', () => {
  it('aucune dépendance en boucle', () => {
    const done = new Set();
    const loops = [];
    const visit = (file, path) => {
      if (path.includes(file)) return loops.push([...path.slice(path.indexOf(file)), file].join(' → '));
      if (done.has(file)) return;
      for (const next of graph.get(file) ?? []) visit(next, [...path, file]);
      done.add(file);
    };
    for (const file of graph.keys()) visit(file, []);
    expect(loops).toEqual([]);
  });

  it('l’application (src) ne dépend jamais du serveur', () => {
    const wrong = [...graph].filter(([file, deps]) => file.startsWith('src/') && deps.some((d) => !d.startsWith('src/')));
    expect(wrong.map(([file]) => file)).toEqual([]);
  });

  it('les moteurs des organismes ne sont utilisés que par leur registre', () => {
    const wrong = [...graph].filter(([file, deps]) => !file.startsWith('src/formats/')
      && deps.some((d) => d.startsWith('src/formats/') && d !== 'src/formats/index.js'));
    expect(wrong.map(([file]) => file)).toEqual([]);
  });

  it(`aucun fichier ne dépasse ${MAX_LINES} lignes`, () => {
    const long = files.map((file) => [file, read(file).trimEnd().split('\n').length]).filter(([, n]) => n > MAX_LINES);
    expect(long).toEqual([]);
  });
});
