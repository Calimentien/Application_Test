import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { staleData } from '../src/alerts.js';
import { isValidState } from '../src/store.js';
import { AccountError, createAuth } from './auth.js';
import { accountPage, activityPage, adminPage, loginPage, STATIC } from './pages.js';
import { createStorage } from './storage.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const HTML = { 'Content-Type': TYPES['.html'] };
const TEXT = { 'Content-Type': 'text/plain; charset=utf-8' };
const MAX_BODY = 20 * 1024 * 1024;
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cache-Control': 'no-store',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

async function body(req, limit = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Envoi trop volumineux'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** secureCookie : à désactiver uniquement pour un essai local en HTTP. */
export function createApp({ dataDir, distDir, secureCookie = true, trustProxy = false }) {
  const auth = createAuth(dataDir);
  const storage = createStorage(dataDir);
  let lock = Promise.resolve(); // les écritures passent l'une après l'autre
  const exclusive = (task) => {
    const run = lock.then(task);
    lock = run.catch(() => {});
    return run;
  };
  const cookie = (token, maxAge) => `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookie ? '; Secure' : ''}`;

  const formOf = async (req) => new URLSearchParams((await body(req, 4096)).toString());

  const appVersion = () => readFile(join(distDir, 'version.txt'), 'utf8').catch(() => '');

  async function login(req, send, ip) {
    const version = await appVersion();
    const page = (status, message) => send(status, loginPage(message, version), HTML);
    if (!(await auth.configured())) return page(503, 'Aucun mot de passe défini sur le serveur.');
    if (req.method !== 'POST') return page(200, req.url.endsWith('?inactif') ? 'Déconnecté après 15 minutes d’inactivité.' : undefined);
    const form = await formOf(req);
    const created = await auth.login(ip, form.get('user') ?? '', form.get('password') ?? '');
    if (created === 'blocked') return page(429, 'Trop d’essais. Réessayez dans 15 minutes.');
    if (!created) return page(401, 'Identifiant ou mot de passe incorrect.');
    return send(303, '', { Location: '/', 'Set-Cookie': cookie(created, auth.maxAge) });
  }

  // Routes de l'API : « MÉTHODE chemin ».
  const api = {
    'POST /api/logout': ({ send, token }) => { auth.logout(token); return send(204, '', { 'Set-Cookie': cookie('', 0) }); },
    'GET /api/me': ({ json, me }) => json(200, { user: me.user, role: me.role }),
    'GET /api/state': async ({ json }) => json(200, await exclusive(() => storage.load())),
    async 'PUT /api/state'({ req, json }) {
      let input;
      try { input = JSON.parse(await body(req)); } catch (e) { if (e.status) throw e; return json(400, { error: 'Données illisibles' }); }
      if (!isValidState(input?.state)) return json(400, { error: 'Données invalides' });
      return exclusive(async () => {
        if (input.revision !== (await storage.load()).revision) return json(409, { error: 'Données modifiées ailleurs' });
        return json(200, { revision: await storage.save(input.state) });
      });
    },
    async 'POST /api/files'({ req, json, url }) {
      const organisme = url.searchParams.get('organisme');
      const name = url.searchParams.get('name');
      if (!organisme || !name) return json(400, { error: 'Organisme et nom requis' });
      return json(201, { file: await storage.addFile(organisme, name, await body(req)) });
    },
  };

  async function siteFile(pathname, send) {
    const root = normalize(distDir);
    let path;
    try { path = join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); } catch { return send(400); }
    if (!path.startsWith(root + sep)) return send(404);
    try {
      return send(200, await readFile(path), { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    } catch {
      return send(404, 'Introuvable');
    }
  }

  async function handle(req, res) {
    const send = (status, content = '', headers = {}) => { res.writeHead(status, { ...HEADERS, ...headers }); res.end(content); };
    const json = (status, data) => send(status, JSON.stringify(data), { 'Content-Type': 'application/json' });
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;
    const token = /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1];
    // Derrière Caddy, la dernière adresse de X-Forwarded-For est celle du visiteur.
    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;

    // Fichiers de l'écran de connexion : nécessaires avant d'être connecté.
    if (Object.hasOwn(STATIC, pathname)) return send(200, ...STATIC[pathname]);
    if (pathname === '/login') return login(req, send, ip);

    const me = await auth.session(token);
    const isApi = pathname.startsWith('/api/');
    if (!me) return isApi ? json(401, { error: 'Session expirée' }) : send(303, '', { Location: '/login' });
    if (pathname === '/deconnexion' && req.method === 'POST') {
      if ((await formOf(req)).get('csrf') !== me.csrf) return send(403, 'Formulaire périmé : rechargez la page.', TEXT);
      auth.logout(token);
      return send(303, '', { Location: '/login', 'Set-Cookie': cookie('', 0) });
    }
    if (['/admin', '/compte', '/activites'].includes(pathname)) return accountRoutes(req, send, pathname, me, token);
    if (!isApi) return siteFile(pathname, send);

    // Un autre site ne peut pas ajouter cet en-tête : protection contre les requêtes forgées.
    const writing = req.method !== 'GET';
    if (writing && req.headers['x-app'] !== 'placements') return json(403, { error: 'Requête refusée' });
    const route = `${req.method} ${pathname}`;
    // Tout ce qui modifie les données est réservé aux administrateurs.
    if (writing && route !== 'POST /api/logout' && me.role !== 'admin') return json(403, { error: 'Accès en lecture seule' });
    return Object.hasOwn(api, route) ? api[route]({ req, send, json, url, me, token }) : json(404, { error: 'Inconnu' });
  }

  async function accountRoutes(req, send, path, me, token) {
    if (path !== '/compte' && me.role !== 'admin') return send(403, 'Réservé à l’administrateur.', TEXT);
    let messages = {};
    let status = 200;
    if (req.method === 'POST' && path !== '/activites') {
      const form = await formOf(req);
      // Jeton propre à la session : un autre site ne peut pas soumettre ces formulaires à votre place.
      if (form.get('csrf') !== me.csrf) return send(403, 'Formulaire périmé : rechargez la page.', TEXT);
      try {
        messages = { done: await (path === '/compte' ? changePassword(form, token) : manageUser(form, me)) };
      } catch (error) {
        if (!(error instanceof AccountError)) throw error;
        messages = { error: error.message };
        status = 400;
      }
    }
    const { state } = await exclusive(() => storage.load());
    const organismes = [...new Set(Object.values(state.placements).map((p) => p.organisme))].sort((a, b) => a.localeCompare(b, 'fr'));
    const version = await appVersion();
    const common = { csrf: me.csrf, organismes, prets: Object.keys(state.loans ?? {}), alerts: staleData(state), version, ...messages };
    let page;
    if (path === '/admin') page = adminPage({ users: await auth.list(), me: me.user, ...common });
    else if (path === '/activites') page = activityPage({ entries: await auth.activity(), ...common });
    else page = accountPage({ isAdmin: me.role === 'admin', ...common });
    return send(status, page, HTML);
  }

  async function changePassword(form, token) {
    if (form.get('password') !== form.get('again')) throw new AccountError('Les deux saisies diffèrent.');
    await auth.changeOwnPassword(token, form.get('current') ?? '', form.get('password') ?? '');
    return 'Mot de passe changé.';
  }

  /** Renvoie le message de confirmation. */
  async function manageUser(form, me) {
    const [action, role] = [form.get('action'), form.get('role')];
    const user = form.get('user') ?? '';
    const password = form.get('password') ?? '';
    if (action === 'create') {
      await auth.create(user, password, role);
      return `Utilisateur « ${user} » créé.`;
    }
    if (user.toLocaleLowerCase('fr') === me.user.toLocaleLowerCase('fr')) {
      throw new AccountError('Vous ne pouvez pas modifier ni supprimer votre propre compte ici.');
    }
    if (action === 'update') {
      await auth.update(user, { password, role });
      return `Utilisateur « ${user} » mis à jour.`;
    }
    if (action !== 'remove' || !form.get('confirm')) throw new AccountError('Action non confirmée.');
    await auth.remove(user);
    return `Utilisateur « ${user} » supprimé.`;
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!error.status) console.error(error);
      if (!res.headersSent) res.writeHead(error.status ?? 500, HEADERS);
      res.end();
    });
  });
}
