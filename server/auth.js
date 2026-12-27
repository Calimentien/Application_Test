// Comptes et sessions. Deux rôles : « admin » (tout) et « lecteur » (consultation seule).
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const SESSION_MS = 12 * 3600 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
export const ROLES = { lecteur: 'Lecture seule', admin: 'Administrateur' };

/** Erreur dont le message peut être affiché à l'utilisateur. */
export class AccountError extends Error {}

const sameName = (a, b) => a.toLocaleLowerCase('fr') === b.toLocaleLowerCase('fr');
const find = (users, name) => users.find((u) => sameName(u.user, name));

async function readUsers(root) {
  let data;
  try {
    data = JSON.parse(await readFile(join(root, 'acces.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error; // un fichier abîmé ne doit pas être remplacé par une liste vide
  }
  // Ancien format : un seul compte, qui devient administrateur.
  return data.users ?? [{ ...data, role: 'admin' }];
}

async function writeUsers(root, users) {
  await mkdir(root, { recursive: true });
  const path = join(root, 'acces.json');
  await writeFile(`${path}.tmp`, JSON.stringify({ users }, null, 1), { mode: 0o600 });
  await rename(`${path}.tmp`, path);
}

async function secretOf(password) {
  if (password.length < 12) throw new AccountError('Le mot de passe doit contenir au moins 12 caractères.');
  const salt = randomBytes(16);
  return { salt: salt.toString('hex'), hash: (await derive(password, salt, 64)).toString('hex') };
}

async function matches(account, password) {
  // Compte inconnu : on calcule quand même, pour ne pas révéler quels identifiants existent.
  const hash = await derive(password, Buffer.from(account?.salt ?? '00', 'hex'), 64);
  return !!account && timingSafeEqual(hash, Buffer.from(account.hash, 'hex'));
}

const checkName = (name) => {
  if (!/^[\p{L}\p{N}._@-]{1,40}$/u.test(name)) throw new AccountError('Identifiant : 1 à 40 lettres, chiffres ou . _ - @, sans espace.');
};
const checkRole = (role) => {
  if (!Object.hasOwn(ROLES, role)) throw new AccountError('Rôle inconnu.');
};
const keepAnAdmin = (users) => {
  if (!users.some((u) => u.role === 'admin')) throw new AccountError('Il doit rester au moins un administrateur.');
};

/** Utilisé par la ligne de commande : crée ou répare un compte administrateur. */
export async function setPassword(root, user, password) {
  checkName(user);
  const users = await readUsers(root);
  const account = { user: find(users, user)?.user ?? user, ...(await secretOf(password)), role: 'admin' };
  await writeUsers(root, [...users.filter((u) => !sameName(u.user, user)), account]);
}

export function createAuth(root) {
  const sessions = new Map(); // jeton → { user, hash, csrf, expires } ; un redémarrage déconnecte
  const failures = new Map();
  let lock = Promise.resolve();
  /** Les modifications de comptes passent l'une après l'autre. */
  const change = (task) => {
    const run = lock.then(async () => {
      const users = await readUsers(root);
      const next = await task(users);
      keepAnAdmin(next);
      await writeUsers(root, next);
    });
    lock = run.catch(() => {});
    return run;
  };

  /** Compte l'essai avant tout calcul, pour que des requêtes simultanées ne contournent pas la limite. */
  const attempt = (key) => {
    let f = failures.get(key);
    if (!f || Date.now() - f.since >= WINDOW_MS) { f = { count: 0, since: Date.now() }; failures.set(key, f); }
    return ++f.count <= MAX_FAILURES;
  };

  return {
    configured: async () => (await readUsers(root)).length > 0,
    /** Renvoie un jeton de session, 'blocked', ou null. */
    async login(ip, user, password) {
      if (!attempt(ip)) return 'blocked';
      const account = find(await readUsers(root), user);
      if (!(await matches(account, password))) return null;
      failures.delete(ip);
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { user: account.user, hash: account.hash, csrf: randomBytes(32).toString('hex'), expires: Date.now() + SESSION_MS });
      return token;
    },
    /** La session tombe à l'expiration, si le compte est supprimé ou si son mot de passe change. */
    async session(token) {
      const s = sessions.get(token);
      if (!s) return null;
      const account = find(await readUsers(root), s.user);
      if (s.expires > Date.now() && account?.hash === s.hash) return { user: account.user, role: account.role, csrf: s.csrf };
      sessions.delete(token);
      return null;
    },
    logout: (token) => sessions.delete(token),

    list: async () => (await readUsers(root)).map(({ user, role }) => ({ user, role })),
    create: (user, password, role) => change(async (users) => {
      checkName(user);
      checkRole(role);
      if (find(users, user)) throw new AccountError('Cet identifiant existe déjà.');
      return [...users, { user, role, ...(await secretOf(password)) }];
    }),
    update: (user, { password, role }) => change(async (users) => {
      if (!find(users, user)) throw new AccountError('Utilisateur inconnu.');
      if (role) checkRole(role);
      const secret = password ? await secretOf(password) : {};
      return users.map((u) => (sameName(u.user, user) ? { ...u, ...secret, role: role || u.role } : u));
    }),
    remove: (user) => change((users) => users.filter((u) => !sameName(u.user, user))),

    async changeOwnPassword(token, current, next) {
      const s = sessions.get(token);
      if (!attempt(`compte:${s.user}`)) throw new AccountError('Trop d’essais. Réessayez dans 15 minutes.');
      await change(async (users) => {
        const account = find(users, s.user);
        if (!(await matches(account, current))) throw new AccountError('Mot de passe actuel incorrect.');
        const secret = await secretOf(next);
        s.hash = secret.hash; // cette session reste ouverte, les autres tombent
        return users.map((u) => (u === account ? { ...u, ...secret } : u));
      });
      failures.delete(`compte:${s.user}`);
    },
    maxAge: SESSION_MS / 1000,
  };
}
