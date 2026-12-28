import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { setPassword } from '../server/auth.js';
import { createStorage, folderOf } from '../server/storage.js';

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
    const fond = await fetch(`${url}/fond.svg`);
    expect([fond.status, fond.headers.get('content-type')]).toEqual([200, 'image/svg+xml']);
    expect((await fetch(`${url}/oeil.js`)).headers.get('content-type')).toContain('javascript');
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

describe('utilisateurs', () => {
  let admin;
  let reader;
  let csrf;
  const signIn = async (user, pass, ip) => {
    const res = await fetch(`${url}/login`, { method: 'POST', redirect: 'manual', headers: { 'X-Forwarded-For': ip }, body: new URLSearchParams({ user, password: pass }) });
    return res.headers.get('set-cookie')?.split(';')[0];
  };
  const as = (who, path, options = {}) => fetch(url + path, { redirect: 'manual', ...options, headers: { cookie: who, 'X-App': 'placements' } });
  const form = (who, path, fields) => as(who, path, { method: 'POST', body: new URLSearchParams(fields) });
  const secret = 'secret-du-lecteur';

  it('un ancien compte unique devient administrateur', async () => {
    const path = join(dir, 'data', 'acces.json');
    const [account] = JSON.parse(await readFile(path, 'utf8')).users;
    const { role, ...legacy } = account;
    await writeFile(path, JSON.stringify(legacy));
    admin = await signIn('moi', password, '3.3.3.3');
    expect(await (await as(admin, '/api/me')).json()).toEqual({ user: 'moi', role: 'admin' });
  });
  it('les formulaires exigent le jeton de la session', async () => {
    csrf = /name="csrf" value="([a-f0-9]+)"/.exec(await (await as(admin, '/admin')).text())[1];
    expect((await form(admin, '/admin', { action: 'create', user: 'intrus', password: secret, role: 'admin' })).status).toBe(403);
  });
  it('crée un lecteur, sans doublon', async () => {
    const fields = { csrf, action: 'create', user: 'Invite', password: secret, role: 'lecteur' };
    expect((await form(admin, '/admin', fields)).status).toBe(200);
    expect((await form(admin, '/admin', { ...fields, user: 'invite' })).status).toBe(400);
    reader = await signIn('invite', secret, '4.4.4.4');
    expect(reader).toBeTruthy();
  });
  it('le lecteur consulte mais ne modifie rien', async () => {
    expect((await as(reader, '/api/state')).status).toBe(200);
    expect((await as(reader, '/api/state', { method: 'PUT', body: '{}' })).status).toBe(403);
    expect((await as(reader, '/api/files?organisme=A&name=x', { method: 'POST', body: 'x' })).status).toBe(403);
    expect((await as(reader, '/admin')).status).toBe(403);
  });
  it('on ne peut pas se supprimer soi-même', async () => {
    expect((await form(admin, '/admin', { csrf, action: 'remove', user: 'MOI', confirm: 'on' })).status).toBe(400);
  });
  it('les pages du compte listent les organismes et permettent de se déconnecter', async () => {
    const session = await signIn('moi', password, '5.5.5.5');
    const page = await (await as(session, '/compte')).text();
    expect(page).toContain('#/organisme/A');
    const token = /name="csrf" value="([a-f0-9]+)"/.exec(page)[1];
    expect((await form(session, '/deconnexion', {})).status).toBe(403);
    expect((await form(session, '/deconnexion', { csrf: token })).status).toBe(303);
    expect((await as(session, '/api/me')).status).toBe(401);
  });
  it('le lecteur change son mot de passe et reste connecté', async () => {
    const token = /name="csrf" value="([a-f0-9]+)"/.exec(await (await as(reader, '/compte')).text())[1];
    const next = 'nouveau-secret-long';
    expect((await form(reader, '/compte', { csrf: token, current: secret, password: next, again: next })).status).toBe(200);
    expect((await as(reader, '/api/me')).status).toBe(200);
  });
  it('supprimer un compte ferme sa session', async () => {
    expect((await form(admin, '/admin', { csrf, action: 'remove', user: 'Invite', confirm: 'on' })).status).toBe(200);
    expect((await as(reader, '/api/me')).status).toBe(401);
  });
});

describe('rangement des prêts', () => {
  it('conserve puis efface les échéanciers', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'prets-'));
    const storage = createStorage(dir);
    const empty = { version: 1, placements: {}, values: [], flows: [], profiles: {}, imports: [] };
    const loans = { Maison: { name: 'Maison', schedule: [['2025-01-05', 100, 90, 10, 0, 910]] } };
    await storage.save({ ...empty, loans });
    expect((await storage.load()).state.loans).toEqual(loans);
    await storage.save({ ...empty, loans: {} });
    expect((await storage.load()).state.loans).toBeUndefined();
    await storage.save({ ...empty, delays: { Livrets: 12 } });
    expect((await storage.load()).state.delays).toEqual({ Livrets: 12 });
    await storage.save(empty);
    expect((await storage.load()).state.delays).toBeUndefined();
    await rm(dir, { recursive: true, force: true });
  });
});
