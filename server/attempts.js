// Frein aux essais de mot de passe : dix essais, puis cinq minutes d'attente avant dix nouveaux essais.
import { isIPv6 } from 'node:net';

export const MAX_ATTEMPTS = 10;
export const WAIT_MINUTES = 5;
const WAIT_MS = WAIT_MINUTES * 60 * 1000;

/** Un abonné IPv6 dispose de milliards d'adresses : elles partagent un compteur, celui de leur réseau (/64). */
export function networkOf(ip) {
  if (!isIPv6(ip)) return ip;
  if (ip.includes('.')) return ip.split(':').pop(); // IPv4 notée en IPv6
  const [head, tail] = ip.split('%')[0].split('::').map((part) => part.split(':').filter(Boolean));
  const groups = tail ? [...head, ...Array(8 - head.length - tail.length).fill('0'), ...tail] : head;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':')}::/64`;
}

export function createAttempts() {
  const counters = new Map(); // clé → { count, last } ; last : dernier essai autorisé
  const expired = (counter) => Date.now() - counter.last >= WAIT_MS;
  return {
    /** À appeler avant tout calcul, pour que des requêtes simultanées ne contournent pas la limite. Un essai refusé ne prolonge pas l'attente. */
    allow(key) {
      // Les compteurs périmés sont oubliés, pour que la mémoire ne grossisse pas sans fin.
      for (const [k, counter] of counters) if (expired(counter)) counters.delete(k);
      const counter = counters.get(key) ?? { count: 0, last: 0 };
      counters.set(key, counter);
      if (++counter.count > MAX_ATTEMPTS) return false;
      counter.last = Date.now();
      return true;
    },
    /** Vrai au premier refus seulement : une rafale d'essais ne doit pas chasser le reste du journal. */
    justBlocked: (key) => counters.get(key)?.count === MAX_ATTEMPTS + 1,
    reset: (key) => counters.delete(key),
  };
}
