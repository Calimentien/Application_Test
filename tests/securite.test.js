// Contrôles de sécurité (OWASP Top 10) : voir SECURITE.md.
import { execFileSync } from 'node:child_process';
import { scryptSync } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.js';
import { setPassword } from '../server/auth.js';
import { BLOCKED, REFUSED, createJournal, isFailure } from '../server/journal.js';
import { createLimiter } from '../server/limiter.js';
import { demoData } from '../src/demo.js';
import { emptyState, merge } from '../src/store.js';
import { isValidState } from '../src/validate.js';
import { lastDataList } from '../src/alerts.js';

const password = 'mot-de-passe-de-securite';
let dir;
let server;
let url;
const logs = [];

const login = (user, pass, ip = '10.0.0.1') => fetch(`${url}/login`, {
  method: 'POST', redirect: 'manual', headers: { 'X-Forwarded-For': ip }, body: new URLSearchParams({ user, password: pass }),
});

beforeAll(async () => {
  vi.spyOn(console, 'log').mockImplementation((line) => logs.push(line));
  dir = await mkdtemp(join(tmpdir(), 'securite-'));
  await mkdir(join(dir, 'dist'));
  await writeFile(join(dir, 'dist', 'index.html'), 'APPLICATION');
  await setPassword(join(dir, 'data'), 'chef', password);
  server = createApp({ dataDir: join(dir, 'data'), distDir: join(dir, 'dist'), trustProxy: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => { server.close(); vi.restoreAllMocks(); await rm(dir, { recursive: true, force: true }); });

describe('A01 contrôle d’accès', () => {
  it('sans connexion, aucune page ni donnée', async () => {
    for (const [method, path] of [['GET', '/'], ['GET', '/admin'], ['GET', '/activites'], ['GET', '/compte'], ['GET', '/api/me'], ['GET', '/api/state'],
      ['PUT', '/api/state'], ['POST', '/api/files?organisme=A&name=x'], ['GET', '/version.txt'], ['GET', '/assets/index.js'], ['POST', '/deconnexion']]) {
      const res = await fetch(url + path, { method, redirect: 'manual', headers: { 'X-App': 'placements' } });
      expect([303, 401], `${method} ${path}`).toContain(res.status);
    }
  });
});

describe('A02 configuration', () => {
  it('en-têtes de protection sur toutes les réponses', async () => {
    for (const path of ['/login', '/api/state', '/oeil.js', '/horloge.js']) {
      const { headers } = await fetch(url + path);
      expect(headers.get('content-security-policy')).toContain("default-src 'self'");
      expect(headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
      expect(headers.get('content-security-policy')).not.toMatch(/script-src[^;]*unsafe|unsafe-eval/);
      expect([headers.get('x-content-type-options'), headers.get('x-frame-options'), headers.get('cross-origin-opener-policy')])
        .toEqual(['nosniff', 'DENY', 'same-origin']);
      expect(headers.get('strict-transport-security')).toContain('max-age=');
    }
  });
  it('conteneur sans privilège', async () => {
    const compose = await readFile('docker-compose.yml', 'utf8');
    for (const rule of ['read_only: true', 'cap_drop: [ALL]', 'no-new-privileges:true']) expect(compose).toContain(rule);
    expect(await readFile('Dockerfile', 'utf8')).toMatch(/^USER node$/m);
  });
});

describe('A04 et A07 mots de passe et sessions', () => {
  const account = async () => JSON.parse(await readFile(join(dir, 'data', 'acces.json'), 'utf8')).users[0];

  it('haché avec scrypt renforcé, jamais en clair', async () => {
    expect((await account()).cost).toEqual({ N: 32768, r: 8, p: 3 });
    expect(await readFile(join(dir, 'data', 'acces.json'), 'utf8')).not.toContain(password);
  });
  it('un ancien mot de passe est renforcé à la connexion suivante', async () => {
    const salt = Buffer.alloc(16, 1);
    await writeFile(join(dir, 'data', 'acces.json'), JSON.stringify({ users: [{ user: 'chef', role: 'admin',
      salt: salt.toString('hex'), hash: scryptSync(password, salt, 64).toString('hex') }] }));
    const res = await login('chef', password);
    expect((await account()).cost?.N).toBe(32768);
    const cookie = res.headers.get('set-cookie').split(';')[0];
    expect((await fetch(`${url}/api/me`, { headers: { cookie } })).status).toBe(200);
  });
  it('mot de passe court refusé', async () => {
    await expect(setPassword(join(dir, 'data'), 'autre', 'court')).rejects.toThrow('12 caractères');
  });
});

describe('A07 inactivité', () => {
  it('la session tombe sans activité, et se prolonge sinon', async () => {
    await setPassword(join(dir, 'data'), 'chef', password);
    vi.useFakeTimers({ toFake: ['Date'] });
    const cookie = (await login('chef', password, '10.0.0.3')).headers.get('set-cookie').split(';')[0];
    const after = async (minutes) => {
      vi.setSystemTime(Date.now() + minutes * 60000);
      return (await fetch(`${url}/api/me`, { headers: { cookie } })).status;
    };
    expect([await after(10), await after(10), await after(17)]).toEqual([200, 200, 401]);
    vi.useRealTimers();
  });
});

describe('A03 versions figées', () => {
  it('désigne les actions GitHub et les images Docker par leur empreinte', async () => {
    const root = new URL('../', import.meta.url);
    const flows = await readdir(new URL('.github/workflows/', root));
    const text = (await Promise.all([...flows.map((f) => `.github/workflows/${f}`), 'Dockerfile', 'docker-compose.yml'].map((f) => readFile(new URL(f, root), 'utf8')))).join('\n');
    const used = [...text.matchAll(/^\s*(?:- )?(?:uses:|FROM|image:)\s+(\S+)/gm)].map((m) => m[1]).filter((name) => !name.startsWith('./'));
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !/@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})$/.test(name))).toEqual([]);
  });
});

describe('A06 vérifications simultanées', () => {
  it('n’en fait que deux à la fois, dans l’ordre, et refuse au-delà de la file', async () => {
    const run = createLimiter({ active: 2, waiting: 3, refusal: () => new Error('plein') });
    let now = 0; let most = 0; const order = [];
    const task = (i) => async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; order.push(i); if (i === 1) throw new Error('raté'); return i; };
    const results = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => run(task(i))));
    expect(results.map((r) => r.value ?? r.reason.message)).toEqual([0, 'raté', 2, 3, 4, 'plein', 'plein']);
    expect([most, order]).toEqual([2, [0, 1, 2, 3, 4]]);
    expect(await run(task(9))).toBe(9); // une tâche ratée a bien rendu sa place
  });
});

describe('A08 profils et historique d’import', () => {
  const state = (fields) => isValidState({ ...emptyState(), ...fields });
  const full = { organisme: 'O', category: 'Autre', headerRow: 0, mapping: { date: 0, name: -1 }, typeMap: { depot: 'versement' }, fixedName: '', signature: 'a|b' };
  it('accepte les profils complets ou anciens', () => {
    for (const p of [full, { organisme: 'O' }, { ...full, amountKind: 'versement' }]) expect(state({ profiles: { k: p } })).toBe(true);
    for (const organisme of [undefined, 'O']) expect(state({ imports: [{ file: 'a', at: 'b', organisme }] })).toBe(true);
  });
  it('refuse les champs du mauvais type', () => {
    for (const bad of [{ organisme: undefined }, { organisme: {} }, { mapping: [] }, { mapping: { date: '0' } }, { headerRow: -1 }, { typeMap: { a: {} } }, { signature: 1 }, { fixedName: [] }]) {
      expect(state({ profiles: { k: { ...full, ...bad } } })).toBe(false);
    }
    expect(state({ imports: [{ file: 'a', at: 'b', organisme: { a: 1 } }] })).toBe(false);
  });
});

describe('A09 journal', () => {
  it('trace les échecs sans recopier les saisies', async () => {
    logs.length = 0;
    await login('mon-secret-tape-par-erreur', 'x', '10.0.0.2');
    await login('chef', 'mauvais-secret', '10.0.0.2');
    expect(logs.join('\n')).toContain('connexion refusée');
    expect(logs.join('\n')).not.toMatch(/mon-secret|mauvais-secret/);
  });
});

describe('A05 et A08 données non fiables', () => {
  const sample = () => {
    const { values, flows } = demoData();
    return merge(emptyState(), { values, flows }, 'Autre').state;
  };
  it('accepte les données de l’application, refuse les champs falsifiés', () => {
    expect(isValidState(sample())).toBe(true);
    for (const forge of [
      (s) => { s.values[0].date = '<img src=x>'; },
      (s) => { s.values[0].value = '12'; },
      (s) => { delete s.flows[0].date; },
      (s) => { Object.values(s.placements)[0].details = { date: '', openLoans: '<b>', months: [] }; },
      (s) => { s.imports = [{ file: 'a' }]; },
    ]) {
      const state = sample();
      forge(state);
      expect(isValidState(state)).toBe(false);
    }
  });
  it('les noms saisis sont échappés à l’affichage', () => {
    const state = { placements: { a: { organisme: '<img src=x onerror=1>', name: 'x' } }, values: [], flows: [] };
    expect(lastDataList(state)).not.toContain('<img');
  });
});

describe('A03 dépôt public', () => {
  it('aucun export, secret ni donnée de comptes suivi par git', () => {
    const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n');
    expect(tracked.filter((f) => /\.(xlsx?|pem|key)$|(^|\/)(\.env|acces\.json|donnees\.json)$|^data\//i.test(f))).toEqual([]);
  });
});

describe('données d’un prêt', () => {
  const withLoans = (loans) => ({ ...emptyState(), loans });
  const row = ['2025-01-05', 100, 90, 10, 0, 910];
  it('accepte un échéancier bien formé', () => {
    expect(isValidState(withLoans({ Maison: { name: 'Maison', schedule: [row] } }))).toBe(true);
  });
  it('refuse le reste', () => {
    for (const loans of [[], { x: { name: 'x', schedule: [] } }, { x: { name: 'x', schedule: [['<img>', 1, 1, 1, 1, 1]] } },
      { x: { name: 'x', schedule: [[...row.slice(0, 5), '1']] } }, { x: { name: 1, schedule: [row] } }, JSON.parse('{"__proto__":{}}')]) {
      expect(isValidState(withLoans(loans))).toBe(false);
    }
  });
});

describe('A03 versions figées', () => {
  it('désigne les actions GitHub et les images Docker par leur empreinte', async () => {
    const root = new URL('../', import.meta.url);
    const flows = await readdir(new URL('.github/workflows/', root));
    const text = (await Promise.all([...flows.map((f) => `.github/workflows/${f}`), 'Dockerfile', 'docker-compose.yml'].map((f) => readFile(new URL(f, root), 'utf8')))).join('\n');
    const used = [...text.matchAll(/^\s*(?:- )?(?:uses:|FROM|image:)\s+(\S+)/gm)].map((m) => m[1]).filter((name) => !name.startsWith('./'));
    expect(used.length).toBeGreaterThan(5);
    expect(used.filter((name) => !/@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})$/.test(name))).toEqual([]);
  });
});

describe('A06 vérifications simultanées', () => {
  it('n’en fait que deux à la fois, dans l’ordre, et refuse au-delà de la file', async () => {
    const run = createLimiter({ active: 2, waiting: 3, refusal: () => new Error('plein') });
    let now = 0; let most = 0; const order = [];
    const task = (i) => async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; order.push(i); if (i === 1) throw new Error('raté'); return i; };
    const results = await Promise.allSettled(Array.from({ length: 7 }, (_, i) => run(task(i))));
    expect(results.map((r) => r.value ?? r.reason.message)).toEqual([0, 'raté', 2, 3, 4, 'plein', 'plein']);
    expect([most, order]).toEqual([2, [0, 1, 2, 3, 4]]);
    expect(await run(task(9))).toBe(9); // une tâche ratée a bien rendu sa place
  });
});

describe('A08 profils et historique d’import', () => {
  const state = (fields) => isValidState({ ...emptyState(), ...fields });
  const full = { organisme: 'O', category: 'Autre', headerRow: 0, mapping: { date: 0, name: -1 }, typeMap: { depot: 'versement' }, fixedName: '', signature: 'a|b' };
  it('accepte les profils complets ou anciens', () => {
    for (const p of [full, { organisme: 'O' }, { ...full, amountKind: 'versement' }]) expect(state({ profiles: { k: p } })).toBe(true);
    for (const organisme of [undefined, 'O']) expect(state({ imports: [{ file: 'a', at: 'b', organisme }] })).toBe(true);
  });
  it('refuse les champs du mauvais type', () => {
    for (const bad of [{ organisme: undefined }, { organisme: {} }, { mapping: [] }, { mapping: { date: '0' } }, { headerRow: -1 }, { typeMap: { a: {} } }, { signature: 1 }, { fixedName: [] }]) {
      expect(state({ profiles: { k: { ...full, ...bad } } })).toBe(false);
    }
    expect(state({ imports: [{ file: 'a', at: 'b', organisme: { a: 1 } }] })).toBe(false);
  });
});

describe('A09 journal', () => {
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
  it('refuse une adresse mal formée sans erreur interne ni trace', async () => {
    const errors = vi.spyOn(console, 'error');
    const { port } = new URL(url);
    const status = await new Promise((done, fail) => { request({ port, path: '//' }, (res) => { res.resume(); done(res.statusCode); }).on('error', fail).end(); });
    expect([status, errors.mock.calls.length]).toEqual([400, 0]);
    errors.mockRestore();
  });
});

describe('A09 page « Activités »', () => {
  const sessionOf = async (user, ip) => (await login(user, password, ip)).headers.get('set-cookie').split(';')[0];
  const activity = (cookie) => fetch(`${url}/activites`, { headers: { cookie }, redirect: 'manual' });

  it('montre les connexions et les essais, sans mot de passe ni identifiant inconnu', async () => {
    await setPassword(join(dir, 'data'), 'gardien', password);
    await login('gardien', 'mauvais-mot-de-passe', '10.9.9.9');
    await login('<script>alert(1)</script>', 'secret-tape-par-erreur', '10.9.9.8');
    for (let i = 0; i < 13; i++) await login('gardien', 'mauvais-mot-de-passe', '10.9.9.7');
    const res = await activity(await sessionOf('gardien', '10.9.9.6'));
    const page = await res.text();
    expect(res.status).toBe(200);
    for (const text of ['Connexion refusée', 'Connexion bloquée', '10.9.9.9', 'gardien', 'inconnu']) expect(page).toContain(text);
    expect(page.match(/>Connexion bloquée</g)).toHaveLength(1);
    const stored = (await Promise.all(['journal.json', 'essais.json'].map((f) => readFile(join(dir, 'data', f), 'utf8')))).join();
    for (const secret of [password, 'mauvais-mot-de-passe', 'secret-tape-par-erreur', '<script>']) expect(stored + page).not.toContain(secret === '<script>' ? '<script>alert' : secret);
  });
  it('réservée à l’administrateur', async () => {
    const admin = await sessionOf('gardien', '10.9.9.5');
    const csrf = /name="csrf" value="([a-f0-9]+)"/.exec(await (await fetch(`${url}/admin`, { headers: { cookie: admin } })).text())[1];
    await fetch(`${url}/admin`, { method: 'POST', headers: { cookie: admin }, body: new URLSearchParams({ csrf, action: 'create', user: 'lecteur', password, role: 'lecteur' }) });
    expect((await activity(await sessionOf('lecteur', '10.9.9.4'))).status).toBe(403);
  });
});
