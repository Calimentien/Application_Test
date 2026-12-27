import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { setPassword } from '../server/auth.js';
import { folderOf } from '../server/storage.js';

let dir;
let server;
let url;
let cookie;
const password = 'un-mot-de-passe-long';
const state = {
  version: 1,
  placements: { 'A|x': { id: 'A|x', organisme: 'A', name: 'x' }, '../B|y': { id: '../B|y', organisme: '../B', name: 'y' } },
  values: [{ id: 'A|x', date: '2025-01-01', value: 1 }, { id: '../B|y', date: '2025-01-02', value: 2 }],
  flows: [], profiles: {}, imports: [],
};

const login = (pass, ip = '1.1.1.1') => fetch(`${url}/login`, {
  method: 'POST', redirect: 'manual', headers: { 'X-Forwarded-For': ip },
  body: new URLSearchParams({ user: 'moi', password: pass }),
});
const api = (path, options = {}) => fetch(url + path, { redirect: 'manual', ...options, headers: { cookie, 'X-App': 'placements', ...options.headers } });

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'placements-'));
  await mkdir(join(dir, 'dist'));
  await writeFile(join(dir, 'dist', 'index.html'), 'APPLICATION');
  await setPassword(join(dir, 'data'), 'moi', password);
  server = createApp({ dataDir: join(dir, 'data'), distDir: join(dir, 'dist'), trustProxy: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => { server.close(); await rm(dir, { recursive: true, force: true }); });

describe('contrôle d’accès', () => {
  it('rien n’est accessible sans connexion', async () => {
    expect((await fetch(url, { redirect: 'manual' })).headers.get('location')).toBe('/login');
    expect((await fetch(`${url}/api/state`)).status).toBe(401);
  });
  it('connexion, cookie protégé', async () => {
    expect((await login('mauvais')).status).toBe(401);
    const ok = await login(password);
    expect(ok.status).toBe(303);
    const header = ok.headers.get('set-cookie');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) expect(header).toContain(flag);
    cookie = header.split(';')[0];
    expect(await (await api('/')).text()).toBe('APPLICATION');
  });
  it('bloque après cinq échecs, même simultanés', async () => {
    const statuses = await Promise.all(Array.from({ length: 12 }, () => login('mauvais', '2.2.2.2').then((r) => r.status)));
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect((await login(password, '2.2.2.2')).status).toBe(429);
  });
  it('refuse une écriture sans l’en-tête de l’application', async () => {
    expect((await api('/api/state', { method: 'PUT', headers: { 'X-App': '' }, body: '{}' })).status).toBe(403);
  });
  it('ne sort pas du dossier du site', async () => {
    expect((await api('/..%2fdata%2facces.json')).status).toBe(404);
  });
});

describe('stockage par organisme', () => {
  const put = (revision, value) => api('/api/state', { method: 'PUT', body: JSON.stringify({ revision, state: value }) });

  it('un dossier par organisme, relu à l’identique', async () => {
    expect((await put(0, state)).status).toBe(200);
    const folders = await readdir(join(dir, 'data', 'organismes'));
    expect(folders.sort()).toEqual([folderOf('../B'), folderOf('A')].sort());
    expect((await (await api('/api/state')).json()).state).toEqual(state);
  });
  it('refuse d’écraser avec une version périmée', async () => {
    expect((await put(0, state)).status).toBe(409);
  });
  it('archive le fichier reçu dans le dossier de l’organisme', async () => {
    const res = await api('/api/files?organisme=A&name=..%2F..%2Fexport.csv', { method: 'POST', body: 'contenu' });
    const { file } = await res.json();
    expect(await readFile(join(dir, 'data', 'organismes', folderOf('A'), 'fichiers', file), 'utf8')).toBe('contenu');
  });
  it('la déconnexion invalide la session', async () => {
    expect((await api('/api/logout', { method: 'POST' })).status).toBe(204);
    expect((await api('/api/state')).status).toBe(401);
  });
});
