// Le site Internet d'un organisme : une adresse pour tous ses placements et ses prêts.
import { esc } from './format.js';

const MAX = 500;

/**
 * L'adresse telle qu'elle sera enregistrée, ou null. Seul « https » est accepté (ajouté s'il manque), sans identifiant
 * ni mot de passe : une adresse venue d'une sauvegarde ne doit pas pouvoir exécuter du code.
 */
export function siteUrl(input) {
  const text = String(input).trim();
  const full = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(full)) return null;
  const { protocol, username, password, hostname, href } = new URL(full);
  const safe = protocol === 'https:' && !username && !password && hostname.includes('.') && href.length <= MAX;
  return safe ? href : null;
}

/** links : les adresses de l'état, par nom d'organisme. */
export function linkOf(links, organisme) {
  const url = organisme && Object.hasOwn(links ?? {}, organisme) ? links[organisme] : null;
  return url && siteUrl(url) === url ? url : null;
}

/** Ouvre le site ailleurs, sans lui donner accès à l'application. */
const anchor = (url, attributes, text) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" ${attributes}>${text}</a>`;

/** La petite flèche des listes ; rien sans adresse. */
export function siteIcon(links, organisme, title = organisme) {
  const url = linkOf(links, organisme);
  const label = esc(`Ouvrir le site de ${title} (nouvelle fenêtre)`);
  return url ? anchor(url, `class="site-icon" aria-label="${label}" title="${label}"`, '↗') : '';
}

/** Un nom suivi de sa flèche, sur la même ligne. */
export function withSite(html, links, organisme, title) {
  const icon = siteIcon(links, organisme, title);
  return icon ? `<span class="with-site">${html}${icon}</span>` : html;
}

/** Sur une page : le lien vers le site et, pour qui peut modifier, le bouton qui le saisit. */
export function siteLine(links, organisme, { title = organisme, readOnly } = {}) {
  if (!organisme) return '';
  const url = linkOf(links, organisme);
  const link = url ? anchor(url, 'class="site-open"', `Ouvrir le site de ${esc(title)} ↗`) : '';
  const button = readOnly ? '' : `<button data-site="${esc(organisme)}">${url ? 'Modifier' : 'Ajouter'} le site web</button>`;
  return link || button ? `<p class="site">${link} ${button}</p>` : '';
}
