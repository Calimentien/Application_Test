// Le serveur et les données non fiables : contrôles de sécurité (OWASP Top 10, voir SECURITE.md), comptes et stockage.
// Un seul serveur pour tout le fichier : les essais se suivent, chacun depuis sa propre adresse IP.
import { execFileSync } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { createAttempts, networkOf } from '../server/attempts.js';
import { setPassword } from '../server/auth.js';
import { BLOCKED, createJournal, isFailure, REFUSED } from '../server/journal.js';
import { createLimiter } from '../server/limiter.js';
import { createStorage, folderOf } from '../server/storage.js';
import { lastDataList } from '../src/alerts.js';
import { demoData } from '../src/demo.js';
import { emptyState, merge } from '../src/store.js';
import { isValidState } from '../src/validate.js';

const password = 'mot-de-passe-de-securite';
const secret = 'secret-du-lecteur';
const logs = [];
let dir;
let server;
let url;
let admin;
let csrf;
let reader;

let visitor = 0;
const login = (user, pass, ip = `10.0.0.${++visitor}`) => fetch(`${url}/login`, {
  method: 'POST', redirect: 'manual', headers: { 'X-Forwarded-For': ip }, body: new URLSearchParams({ user, password: pass }),
});
const signIn = async (user, pass = password) => (await login(user, pass)).headers.get('set-cookie')?.split(';')[0];
/** Une demande avec la session « who ». */
const as = (who, path, { headers, ...options } = {}) => fetch(url + path, { redirect: 'manual', ...options, headers: { cookie: who, 'X-App': 'placements', ...headers } });
const form = (who, path, fields) => as(who, path, { method: 'POST', body: new URLSearchParams(fields) });
const csrfOf = async (who, path) => /name="csrf" value="([a-f0-9]+)"/.exec(await (await as(who, path)).text())[1];
const statuses = async (n, attempt) => (await Promise.all(Array.from({ length: n }, (_, i) => attempt(i)))).map((r) => r.status);
const count = (list, value) => list.filter((v) => v === value).length;
const data = (...path) => join(dir, 'data', ...path);

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation((line) => logs.push(line));
  dir = await mkdtemp(join(tmpdir(), 'securite-'));
  await mkdir(join(dir, 'dist', 'assets'), { recursive: true });
  await writeFile(join(dir, 'dist', 'index.html'), 'APPLICATION');
  await writeFile(join(dir, 'dist', 'assets', 'app-abc.js'), '// code\n'.repeat(400));
  await setPassword(data(), 'chef', password);
  server = createApp({ dataDir: data(), distDir: join(dir, 'dist'), trustProxy: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
  admin = await signIn('chef');
  csrf = await csrfOf(admin, '/admin');
  await form(admin, '/admin', { csrf, action: 'create', user: 'Invite', password: secret, role: 'lecteur' });
  reader = await signIn('invite', secret);
});
afterAll(async () => { server.close(); vi.restoreAllMocks(); await rm(dir, { recursive: true, force: true }); });

describe('A01 contrôle d’accès', () => {
  const WRITES = [['PUT', '/api/state'], ['POST', '/api/files?organisme=A&name=x']];

  it('sans connexion, aucune page ni donnée ; seulement l’écran de connexion', async () => {
    for (const [method, path] of [['GET', '/'], ['GET', '/admin'], ['GET', '/activites'], ['GET', '/compte'], ['GET', '/api/me'], ['GET', '/api/state'],
      ...WRITES, ['GET', '/version.txt'], ['GET', '/assets/app-abc.js'], ['POST', '/deconnexion']]) {
      const res = await as('', path, { method });
      expect([res.status, res.headers.get('location')], `${method} ${path}`).toEqual(path.startsWith('/api/') ? [401, null] : [303, '/login']);
    }
    for (const [path, type] of [['/fond.svg', 'image/svg+xml'], ['/oeil.js', 'text/javascript; charset=utf-8']]) {
      expect((await as('', path)).headers.get('content-type')).toBe(type);
    }
  });
  it('le lecteur consulte mais ne modifie rien', async () => {
    expect(await (await as(reader, '/api/me')).json()).toEqual({ user: 'Invite', role: 'lecteur' });
    expect((await as(reader, '/api/state')).status).toBe(200);
    for (const [method, path] of [...WRITES, ['GET', '/admin'], ['GET', '/activites']]) expect((await as(reader, path, { method })).status, path).toBe(403);
  });
  it('un autre site ne peut rien envoyer, et le dossier du site ne se quitte pas', async () => {
    expect((await as(admin, '/api/state', { method: 'PUT', headers: { 'X-App': '' }, body: '{}' })).status).toBe(403);
    for (const path of ['/admin', '/deconnexion']) expect((await form(admin, path, { action: 'create', user: 'intrus', password: secret, role: 'admin' })).status).toBe(403);
    expect((await as(admin, '/..%2fdata%2facces.json')).status).toBe(404);
  });
});

describe('A02 configuration', () => {
  it('en-têtes de protection sur toutes les réponses', async () => {
    for (const path of ['/login', '/api/state', '/horloge.js']) {
      const { headers } = await fetch(url + path);
      const policy = headers.get('content-security-policy');
      for (const rule of ["default-src 'self'", "frame-ancestors 'none'"]) expect(policy).toContain(rule);
      expect(policy).not.toMatch(/script-src[^;]*unsafe|unsafe-eval/);
      expect(['x-content-type-options', 'x-frame-options', 'cross-origin-opener-policy'].map((h) => headers.get(h))).toEqual(['nosniff', 'DENY', 'same-origin']);
      expect(headers.get('strict-transport-security')).toContain('max-age=');
    }
  });
  it('conteneur sans privilège', async () => {
    const compose = await readFile('docker-compose.yml', 'utf8');
    for (const rule of ['read_only: true', 'cap_drop: [ALL]', 'no-new-privileges:true']) expect(compose).toContain(rule);
    expect(await readFile('Dockerfile', 'utf8')).toMatch(/^USER node$/m);
  });
  it('compresse les données, garde les fichiers versionnés, jamais une page avec un jeton', async () => {
    const script = await as(admin, '/assets/app-abc.js');
    expect([script.headers.get('content-encoding'), script.headers.get('cache-control')]).toEqual(['gzip', 'private, max-age=31536000, immutable']);
    expect(await script.text()).toHaveLength(3200);
    expect((await as(admin, '/assets/app-abc.js', { headers: { 'Accept-Encoding': 'identity' } })).headers.get('content-encoding')).toBeNull();
    for (const path of ['/', '/api/state']) expect((await as(admin, path)).headers.get('cache-control')).toBe('no-store');
    const page = await as(admin, '/compte');
    expect([page.headers.get('content-encoding'), (await page.text()).includes('csrf')]).toEqual([null, true]);
  });
});

describe('A03 dépôt public et versions figées', () => {
  it('désigne les actions GitHub et les images Docker par leur empreinte', async () => {
    const flows = await readdir('.github/workflows');
    const text = (await Promise.all([...flows.map((f) => `.github/workflows/${f}`), 'Dockerfile', 'docker-compose.yml'].map((f) => readFile(f, 'utf8')))).join('\n');
    const used = [...text.matchAll(/^\s*(?:- )?(?:uses:|FROM|image:)\s+(\S+)/gm)].map((m) => m[1]).filter((name) => !name.startsWith('./'));
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !/@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})$/.test(name))).toEqual([]);
    // Les contrôles doivent tourner avec la version de Node installée sur le VPS.
    const nodes = [...text.matchAll(/(?:node-version: |FROM node:)(\d+)/g)].map((m) => m[1]);
    expect([nodes.length, new Set(nodes).size]).toEqual([4, 1]);
  });
  it('aucun export, secret ni donnée de comptes suivi par git', () => {
    const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
    expect(tracked.filter((f) => /\.(xlsx?|pem|key)$|(^|\/)(\.env|acces\.json|donnees\.json)$|^data\//i.test(f))).toEqual([]);
  });
});

describe('A04 et A07 mots de passe et sessions', () => {
  it('cookie protégé, et mot de passe court refusé', async () => {
    expect((await login('chef', 'mauvais')).status).toBe(401);
    const header = (await login('chef', password)).headers.get('set-cookie');
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict']) expect(header).toContain(flag);
    await expect(setPassword(data(), 'autre', 'court')).rejects.toThrow('12 caractères');
  });
  it('un ancien fichier d’accès devient administrateur, avec un hachage renforcé et jamais en clair', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ancien-'));
    const salt = Buffer.alloc(16, 1);
    await writeFile(join(root, 'acces.json'), JSON.stringify({ user: 'chef', salt: salt.toString('hex'), hash: scryptSync(password, salt, 64).toString('hex') }));
    const old = createApp({ dataDir: root, distDir: root });
    await new Promise((resolve) => old.listen(0, '127.0.0.1', resolve));
    const res = await fetch(`http://127.0.0.1:${old.address().port}/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ user: 'chef', password }) });
    old.close();
    const stored = await readFile(join(root, 'acces.json'), 'utf8');
    expect([res.status, JSON.parse(stored).users[0]]).toMatchObject([303, { role: 'admin', cost: { N: 32768, r: 8, p: 3 } }]);
    expect(stored).not.toContain(password);
    await rm(root, { recursive: true, force: true });
  });
  it('la session tombe sans activité, et se prolonge sinon', async () => {
    const cookie = await signIn('chef');
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const after = async (minutes) => { vi.setSystemTime(Date.now() + minutes * 60000); return (await as(cookie, '/api/me')).status; };
      expect([await after(10), await after(10), await after(17)]).toEqual([200, 200, 401]);
    } finally { vi.useRealTimers(); }
  });
  it('se déconnecter invalide la session, depuis l’application et depuis une page du compte', async () => {
    const [one, two] = [await signIn('chef'), await signIn('chef')];
    expect((await as(one, '/api/logout', { method: 'POST' })).status).toBe(204);
    expect((await form(two, '/deconnexion', { csrf: await csrfOf(two, '/compte') })).status).toBe(303);
    for (const who of [one, two]) expect((await as(who, '/api/me')).status).toBe(401);
  });
});

describe('A07 essais limités', () => {
  it('bloque après dix échecs, même simultanés, et par réseau en IPv6', async () => {
    const tries = await statuses(14, () => login('chef', 'mauvais', '2.2.2.2'));
    expect([count(tries, 401), count(tries, 429)]).toEqual([10, 4]);
    const blocked = await login('chef', password, '2.2.2.2');
    expect([blocked.status, (await blocked.text()).includes('Réessayez dans 5 minutes')]).toEqual([429, true]);
    expect(count(await statuses(12, (i) => login('chef', 'mauvais', `2001:db8::${i + 1}`)), 429)).toBe(2);
    expect(['2001:DB8:0:0:1:2:3:4', '2001:db8::', '::1', 'fe80::1%eth0', '::ffff:1.2.3.4', '1.2.3.4', undefined].map(networkOf))
      .toEqual(['2001:db8:0:0::/64', '2001:db8:0:0::/64', '0:0:0:0::/64', 'fe80:0:0:0::/64', '1.2.3.4', '1.2.3.4', undefined]);
  });
  it('rend dix essais après cinq minutes, sans que les essais refusés prolongent l’attente', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const attempts = createAttempts();
      const series = (n) => count(Array.from({ length: n }, () => attempts.allow('a')), true);
      expect(series(12)).toBe(10);
      vi.advanceTimersByTime(4 * 60 * 1000 + 59 * 1000);
      expect(series(3)).toBe(0);
      vi.advanceTimersByTime(1000);
      expect(series(12)).toBe(10);
    } finally { vi.useRealTimers(); }
  });
  it('ne vérifie que deux mots de passe à la fois, dans l’ordre, et refuse au-delà de la file', async () => {
    const run = createLimiter({ active: 2, waiting: 3, refusal: () => new Error('plein') });
    let now = 0; let most = 0; const order = [];
    const task = (i) => async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; order.push(i); if (i === 1) throw new Error('raté'); return i; };
    const results = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => run(task(i))));
    expect(results.map((r) => r.value ?? r.reason.message)).toEqual([0, 'raté', 2, 3, 4, 'plein', 'plein']);
    expect([most, order]).toEqual([2, [0, 1, 2, 3, 4]]);
    expect(await run(task(9))).toBe(9); // une tâche ratée a bien rendu sa place
  });
});

describe('A05 et A08 données non fiables', () => {
  const row = ['2025-01-05', 100, 90, 10, 0, 910];
  const profile = { organisme: 'O', category: 'Autre', headerRow: 0, mapping: { date: 0, name: -1 }, typeMap: { depot: 'versement' }, fixedName: '', signature: 'a|b' };
  const placement = { id: 'a', organisme: 'o', name: 'n' };
  const accepts = (fields) => isValidState({ ...emptyState(), ...fields });
  const { values, flows } = demoData();
  const sample = () => structuredClone(merge(emptyState(), { values, flows }, 'Autre').state);

  it('accepte les données de l’application', () => {
    expect(isValidState(sample())).toBe(true);
    for (const fields of [
      ...[profile, { organisme: 'O' }, { ...profile, amountKind: 'versement' }].map((p) => ({ profiles: { k: p } })),
      ...[undefined, 'O'].map((organisme) => ({ imports: [{ file: 'a', at: 'b', organisme }] })),
      ...[1, 18].map((months) => ({ delays: { Livrets: months } })),
      { loans: { Maison: { name: 'Maison', organisme: 'B', schedule: [row] } } },
      { links: { A: 'https://exemple.fr/' } },
      { placements: { a: { ...placement, taxes: 'net', banque: 'B', libelle: 'L' } } },
    ]) expect(accepts(fields), JSON.stringify(fields)).toBe(true);
  });
  it('refuse les champs falsifiés', () => {
    for (const forge of [
      (s) => { s.values[0].date = '<img src=x>'; },
      (s) => { s.values[0].value = '12'; },
      (s) => { delete s.flows[0].date; },
      (s) => { Object.values(s.placements)[0].details = { date: '', openLoans: '<b>', months: [] }; },
    ]) { const state = sample(); forge(state); expect(isValidState(state)).toBe(false); }
    for (const fields of [
      ...[{ organisme: undefined }, { organisme: {} }, { mapping: [] }, { mapping: { date: '0' } }, { headerRow: -1 }, { typeMap: { a: {} } }, { signature: 1 }, { fixedName: [] }]
        .map((bad) => ({ profiles: { k: { ...profile, ...bad } } })),
      ...[{ file: 'a' }, { file: 'a', at: 'b', organisme: { a: 1 } }].map((entry) => ({ imports: [entry] })),
      ...[0, 19, 1.5, -3, '3'].map((months) => ({ delays: { Livrets: months } })),
      ...[[], { x: { name: 'x', schedule: [] } }, { x: { name: 'x', schedule: [['<img>', 1, 1, 1, 1, 1]] } }, { x: { name: 'x', schedule: [row.with(5, '1')] } },
        { x: { name: 1, schedule: [row] } }, { x: { name: 'x', organisme: 1, schedule: [row] } }, { x: { name: 'x', libelle: 5, schedule: [row] } },
        JSON.parse('{"__proto__":{}}')].map((loans) => ({ loans })),
      ...['javascript:alert(1)', 'http://exemple.fr/', 5].map((link) => ({ links: { A: link } })),
      ...[{ taxes: 'autre' }, { banque: 3 }].map((bad) => ({ placements: { a: { ...placement, ...bad } } })),
    ]) expect(accepts(fields), JSON.stringify(fields)).toBe(false);
  });
  it('les noms saisis sont échappés à l’affichage', () => {
    expect(lastDataList({ placements: { a: { organisme: '<img src=x onerror=1>', name: 'x' } }, values: [], flows: [] })).not.toContain('<img');
  });
  it('refuse une adresse mal formée sans erreur interne ni trace', async () => {
    const errors = vi.spyOn(console, 'error');
    const { port } = new URL(url);
    const status = await new Promise((done, fail) => { request({ port, path: '//' }, (res) => { res.resume(); done(res.statusCode); }).on('error', fail).end(); });
    expect([status, errors.mock.calls.length]).toEqual([400, 0]);
    errors.mockRestore();
  });
});

describe('A09 journal et page « Activités »', () => {
  it('montre les connexions et les essais, sans recopier les saisies', async () => {
    await login('chef', 'mauvais-mot-de-passe', '10.9.9.9');
    await login('<script>alert(1)</script>', 'secret-tape-par-erreur', '10.9.9.8');
    await statuses(13, () => login('chef', 'mauvais-mot-de-passe', '10.9.9.7'));
    const page = await (await as(admin, '/activites')).text();
    for (const text of ['Connexion refusée', 'Connexion bloquée', '10.9.9.9', 'chef', 'inconnu']) expect(page).toContain(text);
    const stored = (await Promise.all(['journal.json', 'essais.json'].map((f) => readFile(data(f), 'utf8')))).join();
    expect(logs.join()).toContain('connexion refusée');
    for (const typed of [password, 'mauvais-mot-de-passe', 'secret-tape-par-erreur', '<script>alert']) expect(stored + page + logs.join()).not.toContain(typed);
  });
  it('garde les événements importants malgré une rafale d’échecs, et reprend l’ancien journal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'journal-'));
    const old = (event, i) => ({ at: new Date(i * 1000).toISOString(), event });
    await writeFile(join(root, 'journal.json'), JSON.stringify(Array.from({ length: 1000 }, (_, i) => old(i % 2 ? REFUSED : 'connexion', i))));
    const journal = createJournal(root);
    for (let i = 0; i < 520; i++) journal.record(i % 10 ? REFUSED : BLOCKED, { ip: '1.1.1.1' });
    await journal.record('compte créé', { user: 'a' });
    const list = await journal.list();
    expect([list.filter(isFailure).length, list.filter((e) => e.event === 'connexion').length, list[0].event]).toEqual([500, 500, 'compte créé']);
    expect(list.every((e, i) => !i || e.at <= list[i - 1].at)).toBe(true);
    expect(await readFile(join(root, 'journal.json'), 'utf8')).not.toContain(REFUSED);
    await rm(root, { recursive: true, force: true });
  });
});

describe('stockage par organisme', () => {
  const state = {
    version: 1,
    placements: { 'A|x': { id: 'A|x', organisme: 'A', name: 'x' }, '../B|y': { id: '../B|y', organisme: '../B', name: 'y' } },
    values: [{ id: 'A|x', date: '2025-01-01', value: 1 }, { id: '../B|y', date: '2025-01-02', value: 2 }],
    flows: [], profiles: {}, imports: [],
  };
  const put = async (revision, value) => (await as(admin, '/api/state', { method: 'PUT', body: JSON.stringify({ revision, state: value }) })).status;
  const path = (organisme) => data('organismes', folderOf(organisme), 'donnees.json');

  it('un dossier par organisme, relu à l’identique, jamais écrasé par une version périmée', async () => {
    expect(await put(0, state)).toBe(200);
    expect((await readdir(data('organismes'))).sort()).toEqual([folderOf('../B'), folderOf('A')].sort());
    expect((await (await as(admin, '/api/state')).json()).state).toEqual(state);
    expect(await put(0, state)).toBe(409);
    expect(await (await as(admin, '/compte')).text()).toContain('#/organisme/A');
  });
  it('ne réécrit que les organismes modifiés, en gardant la version précédente', async () => {
    const times = () => Promise.all(['A', '../B'].map(async (o) => (await stat(path(o))).mtimeMs));
    const before = await times();
    expect(await put(1, { ...state, values: [{ ...state.values[0], value: 9 }, state.values[1]] })).toBe(200);
    const after = await times();
    expect([after[0] > before[0], after[1] === before[1]]).toEqual([true, true]);
    expect(JSON.parse(await readFile(`${path('A')}.precedent`, 'utf8')).values[0].value).toBe(1);
  });
  it('archive le fichier reçu dans le dossier de l’organisme', async () => {
    const { file } = await (await as(admin, '/api/files?organisme=A&name=..%2F..%2Fexport.csv', { method: 'POST', body: 'contenu' })).json();
    expect(await readFile(data('organismes', folderOf('A'), 'fichiers', file), 'utf8')).toBe('contenu');
  });
  it('conserve puis efface prêts, délais et sites', async () => {
    const root = await mkdtemp(join(tmpdir(), 'prets-'));
    const storage = createStorage(root);
    const shared = { loans: { Maison: { name: 'Maison', schedule: [['2025-01-05', 100, 90, 10, 0, 910]] } }, delays: { Livrets: 12 }, links: { A: 'https://exemple.fr/' } };
    await storage.save({ ...emptyState(), ...shared });
    expect((await storage.load()).state).toMatchObject(shared);
    await storage.save(emptyState());
    for (const key of Object.keys(shared)) expect((await storage.load()).state[key]).toBeUndefined();
    await rm(root, { recursive: true, force: true });
  });
});

describe('comptes', () => {
  it('ni doublon, ni suppression de son propre compte', async () => {
    expect((await form(admin, '/admin', { csrf, action: 'create', user: 'INVITE', password: secret, role: 'lecteur' })).status).toBe(400);
    expect((await form(admin, '/admin', { csrf, action: 'remove', user: 'CHEF', confirm: 'on' })).status).toBe(400);
  });
  it('le lecteur change son mot de passe et reste connecté ; l’administrateur change son rôle, et le supprimer ferme sa session', async () => {
    const next = 'nouveau-secret-long';
    expect((await form(reader, '/compte', { csrf: await csrfOf(reader, '/compte'), current: secret, password: next, again: next })).status).toBe(200);
    expect((await form(admin, '/admin', { csrf, action: 'update', user: 'invite', password: '', role: 'admin' })).status).toBe(200);
    expect(await (await as(reader, '/api/me')).json()).toEqual({ user: 'Invite', role: 'admin' });
    expect((await form(admin, '/admin', { csrf, action: 'remove', user: 'Invite', confirm: 'on' })).status).toBe(200);
    expect((await as(reader, '/api/me')).status).toBe(401);
  });
});
