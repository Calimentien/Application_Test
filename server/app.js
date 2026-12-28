// Le serveur : qui peut demander quoi. Les échanges HTTP sont dans http.js, les pages du compte dans accounts.js.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { isValidState } from '../src/validate.js';
import { createAccounts } from './accounts.js';
import { AccountError, createAuth, TOO_MANY } from './auth.js';
import { HEADERS, HTML, TEXT, readBody, readForm, responder } from './http.js';
import { loginPage, STATIC } from './pages.js';
import { createStorage } from './storage.js';

const TYPES = { '.html': HTML['Content-Type'], '.js': 'text/javascript', '.css': 'text/css' };
// Le nom de ces fichiers change avec leur contenu : le navigateur peut les garder sans jamais les redemander.
const VERSIONED = { 'Cache-Control': 'private, max-age=31536000, immutable' };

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
  const appVersion = () => readFile(join(distDir, 'version.txt'), 'utf8').catch(() => '');
  const accounts = createAccounts({ auth, appVersion, loadState: async () => (await exclusive(() => storage.load())).state });

  async function login({ req, send, ip }) {
    const version = await appVersion();
    const page = (status, message) => send(status, loginPage(message, version), HTML);
    if (!(await auth.configured())) return page(503, 'Aucun mot de passe défini sur le serveur.');
    if (req.method !== 'POST') return page(200, req.url.endsWith('?inactif') ? 'Déconnecté après 15 minutes d’inactivité.' : undefined);
    const form = await readForm(req);
    let created;
    try { created = await auth.login(ip, form.get('user') ?? '', form.get('password') ?? ''); } catch (error) {
      if (!(error instanceof AccountError)) throw error;
      return page(503, error.message);
    }
    if (created === 'blocked') return page(429, TOO_MANY);
    if (!created) return page(401, 'Identifiant ou mot de passe incorrect.');
    return send(303, '', { Location: '/', 'Set-Cookie': cookie(created, auth.maxAge) });
  }

  async function logoutForm({ req, send, me, token }) {
    if ((await readForm(req)).get('csrf') !== me.csrf) return send(403, 'Formulaire périmé : rechargez la page.', TEXT);
    auth.logout(token);
    return send(303, '', { Location: '/login', 'Set-Cookie': cookie('', 0) });
  }

  // Routes de l'API : « MÉTHODE chemin ».
  const api = {
    'POST /api/logout': ({ send, token }) => { auth.logout(token); return send(204, '', { 'Set-Cookie': cookie('', 0) }); },
    'GET /api/me': ({ json, me }) => json(200, { user: me.user, role: me.role }),
    'GET /api/state': async ({ json }) => json(200, await exclusive(() => storage.load())),
    async 'PUT /api/state'({ req, json }) {
      let input;
      try { input = JSON.parse(await readBody(req)); } catch (e) { if (e.status) throw e; return json(400, { error: 'Données illisibles' }); }
      if (!isValidState(input?.state)) return json(400, { error: 'Données invalides' });
      return exclusive(async () => {
        if (input.revision !== await storage.revision()) return json(409, { error: 'Données modifiées ailleurs' });
        return json(200, { revision: await storage.save(input.state) });
      });
    },
    async 'POST /api/files'({ req, json, url }) {
      const organisme = url.searchParams.get('organisme');
      const name = url.searchParams.get('name');
      if (!organisme || !name) return json(400, { error: 'Organisme et nom requis' });
      return json(201, { file: await storage.addFile(organisme, name, await readBody(req)) });
    },
  };

  function apiCall(context) {
    const { req, json, pathname, me } = context;
    // Un autre site ne peut pas ajouter cet en-tête : protection contre les requêtes forgées.
    const writing = req.method !== 'GET';
    if (writing && req.headers['x-app'] !== 'placements') return json(403, { error: 'Requête refusée' });
    const route = `${req.method} ${pathname}`;
    // Tout ce qui modifie les données est réservé aux administrateurs.
    if (writing && route !== 'POST /api/logout' && me.role !== 'admin') return json(403, { error: 'Accès en lecture seule' });
    return Object.hasOwn(api, route) ? api[route](context) : json(404, { error: 'Inconnu' });
  }

  async function siteFile({ pathname, send, sendCompressed }) {
    const root = normalize(distDir);
    let path;
    try { path = join(root, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); } catch { return send(400); }
    if (!path.startsWith(root + sep)) return send(404);
    const content = await readFile(path).catch(() => null);
    if (!content) return send(404, 'Introuvable');
    return sendCompressed(200, content, {
      'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
      ...(path.startsWith(join(root, 'assets') + sep) && VERSIONED),
    });
  }

  function contextOf(req, res) {
    // Adresse mal formée, comme « // » : refusée sans rien écrire dans le journal.
    if (!URL.canParse(req.url, 'http://localhost')) throw Object.assign(new Error('Adresse invalide'), { status: 400 });
    const url = new URL(req.url, 'http://localhost');
    return {
      req, url, pathname: url.pathname, ...responder(req, res),
      token: /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1],
      // Derrière Caddy, la dernière adresse de X-Forwarded-For est celle du visiteur.
      ip: (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress,
    };
  }

  async function handle(req, res) {
    const context = contextOf(req, res);
    const { pathname, send, json } = context;
    // Fichiers de l'écran de connexion : nécessaires avant d'être connecté.
    if (Object.hasOwn(STATIC, pathname)) return send(200, ...STATIC[pathname]);
    if (pathname === '/login') return login(context);

    const isApi = pathname.startsWith('/api/');
    const me = await auth.session(context.token);
    if (!me) return isApi ? json(401, { error: 'Session expirée' }) : send(303, '', { Location: '/login' });
    if (isApi) return apiCall({ ...context, me });
    if (pathname === '/deconnexion' && req.method === 'POST') return logoutForm({ ...context, me });
    if (accounts.has(pathname)) return accounts.handle({ ...context, me });
    return siteFile(context);
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!error.status) console.error(error);
      if (!res.headersSent) res.writeHead(error.status ?? 500, HEADERS);
      res.end();
    });
  });
}
