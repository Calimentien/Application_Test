// Numéro de version « Année.Mois.Jour_Heure » (heure de Paris) : celle du dernier changement du code.
import { execFileSync } from 'node:child_process';

export function formatVersion(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${p.year}.${p.month}.${p.day}_${p.hour}h${p.minute}`;
}

/** VERSION_DATE (construction Docker, sans dépôt git), sinon le dernier commit, sinon maintenant. */
export function buildVersion() {
  let date = process.env.VERSION_DATE;
  try {
    date ||= execFileSync('git', ['log', '-1', '--format=%cI'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch { /* pas de dépôt git */ }
  return formatVersion(date ? new Date(date) : new Date());
}
