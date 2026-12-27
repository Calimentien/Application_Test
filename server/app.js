import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { isValidState } from '../src/store.js';
import { createAuth } from './auth.js';
import { createStorage } from './storage.js';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const MAX_BODY = 20 * 1024 * 1024;
const HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
  'Cache-Control': 'no-store',
};

const loginPage = (message) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Connexion</title>
<style>:root{color-scheme:light dark}body{font:16px system-ui,sans-serif;max-width:320px;margin:15vh auto;padding:16px}input,button{font:inherit;width:100%;box-sizing:border-box;padding:8px;margin:4px 0 12px}</style></head>
<body><h1>Mes placements</h1>${message ? `<p role="alert">${message}</p>` : ''}
<form method="post" action="/login"><label>Identifiant<input name="user" autocomplete="username" required></label>
<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button>Se connecter</button></form></body></html>`;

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

  async function handle(req, res) {
    const send = (status, content = '', headers = {}) => { res.writeHead(status, { ...HEADERS, ...headers }); res.end(content); };
    const json = (status, data) => send(status, JSON.stringify(data), { 'Content-Type': 'application/json' });
    const url = new URL(req.url, 'http://localhost');
    const token = /(?:^|;\s*)session=([a-f0-9]+)/.exec(req.headers.cookie ?? '')?.[1];
    // Derrière Caddy, la dernière adresse de X-Forwarded-For est celle du visiteur.
    const ip = (trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;

    if (url.pathname === '/login') {
      const page = (status, message) => send(status, loginPage(message), { 'Content-Type': TYPES['.html'] });
      if (!(await auth.configured())) return page(503, 'Aucun mot de passe défini sur le serveur.');
      if (req.method !== 'POST') return page(200);
      const form = new URLSearchParams((await body(req, 4096)).toString());
      const created = await auth.login(ip, form.get('user') ?? '', form.get('password') ?? '');
      if (created === 'blocked') return page(429, 'Trop d’essais. Réessayez dans 15 minutes.');
      if (!created) return page(401, 'Identifiant ou mot de passe incorrect.');
      return send(303, '', { Location: '/', 'Set-Cookie': cookie(created, auth.maxAge) });
    }

    if (!(await auth.valid(token))) {
      return url.pathname.startsWith('/api/') ? json(401, { error: 'Session expirée' }) : send(303, '', { Location: '/login' });
    }

    if (url.pathname.startsWith('/api/')) {
      // Un autre site ne peut pas ajouter cet en-tête : protection contre les requêtes forgées.
      if (req.method !== 'GET' && req.headers['x-app'] !== 'placements') return json(403, { error: 'Requête refusée' });
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        auth.logout(token);
        return send(204, '', { 'Set-Cookie': cookie('', 0) });
      }
      if (url.pathname === '/api/state' && req.method === 'GET') return json(200, await exclusive(() => storage.load()));
      if (url.pathname === '/api/state' && req.method === 'PUT') {
        let input;
        try { input = JSON.parse(await body(req)); } catch (e) { if (e.status) throw e; return json(400, { error: 'Données illisibles' }); }
        if (!isValidState(input?.state)) return json(400, { error: 'Données invalides' });
        return exclusive(async () => {
          const current = (await storage.load()).revision;
          if (input.revision !== current) return json(409, { error: 'Données modifiées ailleurs' });
          return json(200, { revision: await storage.save(input.state) });
        });
      }
      if (url.pathname === '/api/files' && req.method === 'POST') {
        const organisme = url.searchParams.get('organisme');
        const name = url.searchParams.get('name');
        if (!organisme || !name) return json(400, { error: 'Organisme et nom requis' });
        const content = await body(req);
        return json(201, { file: await storage.addFile(organisme, name, content) });
      }
      return json(404, { error: 'Inconnu' });
    }

    const root = normalize(distDir);
    let path;
    try { path = join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); } catch { return send(400); }
    if (!path.startsWith(root + sep)) return send(404);
    try {
      return send(200, await readFile(path), { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' });
    } catch {
      return send(404, 'Introuvable');
    }
  }

  return createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (!error.status) console.error(error);
      if (!res.headersSent) res.writeHead(error.status ?? 500, HEADERS);
      res.end();
    });
  });
}
