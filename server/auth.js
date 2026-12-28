// Comptes et sessions. Deux rôles : « admin » (tout) et « lecteur » (consultation seule).
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const SESSION_MS = 12 * 3600 * 1000;
// 15 minutes côté navigateur, plus une de marge : il ne signale son activité qu'une fois par minute.
const IDLE_MS = 16 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILURES = 5;
// Paramètres scrypt recommandés par l'OWASP (N=2^15, r=8, p=3). Les comptes plus anciens n'en portent pas.
const COST = { N: 2 ** 15, r: 8, p: 3 };
const LEGACY = { N: 2 ** 14, r: 8, p: 1 };
const hashOf = (password, salt, cost) => derive(password, salt, 64, { ...cost, maxmem: 64 * 1024 * 1024 });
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
  return { salt: salt.toString('hex'), hash: (await hashOf(password, salt, COST)).toString('hex'), cost: COST };
}

async function matches(account, password) {
  // Compte inconnu : on calcule quand même, pour ne pas révéler quels identifiants existent.
  const hash = await hashOf(password, Buffer.from(account?.salt ?? '00', 'hex'), account ? account.cost ?? LEGACY : COST);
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

// Le journal conservé est borné : au-delà, les plus anciens événements sont oubliés.
const JOURNAL_MAX = 1000;

async function readJournal(root) {
  try {
    return JSON.parse(await readFile(join(root, 'journal.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * Journal des événements de sécurité : « docker compose logs app », et journal.json pour la page « Activités »
 * (les journaux de Docker sont perdus à chaque mise à jour). Jamais de mot de passe ni de saisie libre.
 */
function createJournal(root) {
  let queue = Promise.resolve();
  return (event, details, keep = true) => {
    const at = new Date().toISOString();
    console.log(`[securite] ${at} ${event} ${JSON.stringify(details)}`);
    if (!keep) return queue;
    // Un journal impossible à écrire ne doit pas empêcher de se connecter.
    queue = queue.then(async () => {
      const entries = [...(await readJournal(root)), { at, event, ...details }].slice(-JOURNAL_MAX);
      const path = join(root, 'journal.json');
      await writeFile(`${path}.tmp`, JSON.stringify(entries), { mode: 0o600 });
      await rename(`${path}.tmp`, path);
    }).catch((error) => console.error(`[securite] journal non enregistré : ${error.message}`));
    return queue;
  };
}

export function createAuth(root) {
  const journal = createJournal(root);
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
    // Les compteurs périmés sont oubliés, pour que la mémoire ne grossisse pas sans fin.
    for (const [k, v] of failures) if (Date.now() - v.since >= WINDOW_MS) failures.delete(k);
    let f = failures.get(key);
    if (!f || Date.now() - f.since >= WINDOW_MS) { f = { count: 0, since: Date.now() }; failures.set(key, f); }
    return ++f.count <= MAX_FAILURES;
  };
  /** Seul le premier blocage est conservé : une rafale d'essais ne doit pas chasser le reste du journal. */
  const firstBlock = (key) => failures.get(key).count === MAX_FAILURES + 1;

  /** Journalise une modification de compte une fois qu'elle a réussi. */
  const logged = (event, details, done) => done.then(() => journal(event, details));

  return {
    configured: async () => (await readUsers(root)).length > 0,
    /** Renvoie un jeton de session, 'blocked', ou null. */
    async login(ip, user, password) {
      if (!attempt(ip)) { await journal('connexion bloquée', { ip }, firstBlock(ip)); return 'blocked'; }
      let account = find(await readUsers(root), user);
      // Un identifiant inconnu n'est pas recopié : on y tape parfois son mot de passe par erreur.
      if (!(await matches(account, password))) { await journal('connexion refusée', { ip, user: account?.user ?? null }); return null; }
      failures.delete(ip);
      await journal('connexion', { ip, user: account.user });
      if (!account.cost && password.length >= 12) {
        // Mot de passe enregistré avec les anciens réglages : on le renforce au passage.
        const secret = await secretOf(password);
        await change((users) => users.map((u) => (sameName(u.user, account.user) ? { ...u, ...secret } : u)));
        account = { ...account, ...secret };
      }
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { user: account.user, hash: account.hash, csrf: randomBytes(32).toString('hex'), expires: Date.now() + SESSION_MS, seen: Date.now() });
      return token;
    },
    /** La session tombe à l'expiration, après un temps d'inactivité, si le compte est supprimé ou si son mot de passe change. */
    async session(token) {
      const s = sessions.get(token);
      if (!s) return null;
      const account = find(await readUsers(root), s.user);
      if (s.expires > Date.now() && Date.now() - s.seen < IDLE_MS && account?.hash === s.hash) {
        s.seen = Date.now();
        return { user: account.user, role: account.role, csrf: s.csrf };
      }
      sessions.delete(token);
      return null;
    },
    logout: (token) => sessions.delete(token),

    list: async () => (await readUsers(root)).map(({ user, role }) => ({ user, role })),
    create: (user, password, role) => logged('compte créé', { user, role }, change(async (users) => {
      checkName(user);
      checkRole(role);
      if (find(users, user)) throw new AccountError('Cet identifiant existe déjà.');
      return [...users, { user, role, ...(await secretOf(password)) }];
    })),
    update: (user, { password, role }) => logged('compte modifié', { user, role, motDePasse: !!password }, change(async (users) => {
      if (!find(users, user)) throw new AccountError('Utilisateur inconnu.');
      if (role) checkRole(role);
      const secret = password ? await secretOf(password) : {};
      return users.map((u) => (sameName(u.user, user) ? { ...u, ...secret, role: role || u.role } : u));
    })),
    remove: (user) => logged('compte supprimé', { user }, change((users) => users.filter((u) => !sameName(u.user, user)))),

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
      journal('mot de passe changé', { user: s.user });
    },
    /** Les événements conservés, du plus récent au plus ancien. */
    activity: async () => (await readJournal(root)).reverse(),
    maxAge: SESSION_MS / 1000,
  };
}
