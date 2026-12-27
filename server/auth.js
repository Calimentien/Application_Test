import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const SESSION_MS = 12 * 3600 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;

export async function setPassword(root, user, password) {
  if (password.length < 12) throw new Error('Le mot de passe doit contenir au moins 12 caractères.');
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 64);
  await mkdir(root, { recursive: true });
  await writeFile(join(root, 'acces.json'), JSON.stringify({ user, salt: salt.toString('hex'), hash: hash.toString('hex') }), { mode: 0o600 });
}

export function createAuth(root) {
  const sessions = new Map(); // jeton → { expires, hash } ; un redémarrage déconnecte
  const failures = new Map();
  const account = async () => {
    try {
      return JSON.parse(await readFile(join(root, 'acces.json'), 'utf8'));
    } catch {
      return null;
    }
  };

  return {
    configured: async () => !!(await account()),
    /** Renvoie un jeton de session, 'blocked', ou null. */
    async login(ip, user, password) {
      const known = await account();
      if (!known) return null;
      // L'essai est compté avant le calcul, pour que des requêtes simultanées ne contournent pas la limite.
      let f = failures.get(ip);
      if (!f || Date.now() - f.since >= WINDOW_MS) { f = { count: 0, since: Date.now() }; failures.set(ip, f); }
      if (++f.count > MAX_FAILURES) return 'blocked';
      const hash = await derive(password, Buffer.from(known.salt, 'hex'), 64);
      if (!timingSafeEqual(hash, Buffer.from(known.hash, 'hex')) || user !== known.user) return null;
      failures.delete(ip);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { expires: Date.now() + SESSION_MS, hash: known.hash });
      return token;
    },
    /** Une session tombe à l'expiration ou dès que le mot de passe change. */
    async valid(token) {
      const s = sessions.get(token);
      if (!s) return false;
      if (s.expires > Date.now() && s.hash === (await account())?.hash) return true;
      sessions.delete(token);
      return false;
    },
    logout: (token) => sessions.delete(token),
    maxAge: SESSION_MS / 1000,
  };
}
