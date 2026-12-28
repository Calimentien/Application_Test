// Pages rendues par le serveur : connexion, administration, mot de passe. Scripts : œil du mot de passe et menu repliable.
import { readFileSync } from 'node:fs';
import { bell } from '../src/alerts.js';
import { esc } from '../src/format.js';
import { menu } from '../src/menu.js';
import { cardTable } from '../src/ui.js';
import { ROLES } from './auth.js';
import { EVENTS_MAX, FAILURES_MAX, isFailure } from './journal.js';

const asset = (name, type, cache) => [readFileSync(new URL(name, import.meta.url)), { 'Content-Type': type, ...(cache && { 'Cache-Control': cache }) }];
/** Servis sans connexion : paysage original (dessin vectoriel) et bouton « œil ». */
export const STATIC = {
  '/fond.svg': asset('./fond.svg', 'image/svg+xml', 'public, max-age=86400'),
  '/oeil.js': asset('./oeil.js', 'text/javascript; charset=utf-8'),
  '/plis.js': asset('./plis.js', 'text/javascript; charset=utf-8'),
  '/veille.js': asset('../src/veille.js', 'text/javascript; charset=utf-8'),
  '/horloge.js': asset('../src/horloge.js', 'text/javascript; charset=utf-8'),
};

// Même barre et même menu que l'application.
const css = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
const SHELL = css('shell.css');
const APP = css('style.css').replace("@import './shell.css';", SHELL);
const FORMS = 'input,select,button{font:inherit;box-sizing:border-box;padding:7px;margin:4px 0 10px;max-width:100%}label{display:block}label>input:not([type=checkbox]),label>select{display:block;width:100%}fieldset{border:1px solid GrayText;border-radius:8px;margin:0 0 14px;padding:12px}.ok{border-left:4px solid #008a17;padding-left:8px}.erreur{border-left:4px solid #c22f30;padding-left:8px}';

const document = (title, style, body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>${style}</style></head>
<body>${body}</body></html>`;

/** Pages d'un utilisateur connecté : mêmes style et menu que l'application. */
const shell = (title, content, current, { isAdmin, organismes, prets, csrf, version, alerts }) => {
  return document(`${title} — Mes placements`, `${APP}
main{max-width:560px}main:has(.activite){max-width:900px}.activite td{white-space:normal;overflow-wrap:anywhere}h2{margin-top:20px}label{display:block;margin:8px 0}label>input:not([type=checkbox]),label>select{display:block;width:100%;margin-top:4px}fieldset{border:1px solid var(--border);border-radius:10px;margin:14px 0;padding:12px;background:var(--surface)}.ok{border-left:4px solid var(--good);padding-left:8px}.erreur{border-left:4px solid var(--bad);padding-left:8px}
.sidebar form{margin:8px 10px}
@media(max-width:800px){.layout{flex-direction:column;align-items:stretch}.sidebar{display:block;position:static;order:2;width:auto;height:auto;box-shadow:none;border-top:1px solid var(--border)}}`,
  `<header class="topbar"><a class="brand" href="/">📈 Mes placements${version ? `<small class="version" title="Version de l’application">${esc(version)}</small>` : ''}</a><span class="spacer"></span>${bell(alerts, '/')}<time class="clock" id="clock"></time></header><div class="layout">
<nav class="sidebar" aria-label="Menu principal">${menu({
    base: '/', current, organismes, prets, canWrite: isAdmin, remote: true, admin: isAdmin,
    logout: form('/deconnexion', csrf, {}, '<button>Se déconnecter</button>'),
  })}</nav>
<main><h1>${title}</h1>${content}</main></div><script src="/plis.js" defer></script><script src="/veille.js" defer></script><script src="/horloge.js" defer></script>`);
};

const EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="barre" d="M4 3l16 18"/></svg>';

/** Écran de connexion : le formulaire posé sur un paysage. */
const layout = (title, content) => document(title, `:root{color-scheme:light dark;--card:rgba(255,255,255,.9);--ink:#191919}@media(prefers-color-scheme:dark){:root{--card:rgba(20,24,30,.86);--ink:#efefef}}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font:16px system-ui,sans-serif;background:#2b5f94 url(/fond.svg) center/cover no-repeat fixed;color:var(--ink)}
main{width:100%;max-width:340px;padding:8px 26px 18px;border-radius:14px;background:var(--card);box-shadow:0 12px 40px rgba(0,0,0,.35)}button{width:100%;margin-top:6px}label>input{margin-bottom:10px}h1{margin-bottom:0}.version{margin:0 0 14px;font-size:.75rem}.mdp{position:relative;margin:4px 0 10px}.mdp input{width:100%;margin:0;padding-right:44px}.mdp .oeil{position:absolute;right:0;top:0;bottom:0;width:42px;margin:0;padding:0;display:flex;align-items:center;justify-content:center;background:none;border:0;color:inherit;cursor:pointer}.mdp .oeil[hidden]{display:none}.oeil[aria-pressed=false] .barre{display:none}${FORMS}`, `<main><h1>${title}</h1>${content}</main>`);

const notice = ({ error, done }) => (error ? `<p class="erreur" role="alert">${esc(error)}</p>` : done ? `<p class="ok" role="status">${esc(done)}</p>` : '');
const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
const password = (name, text, attrs = '') => `<label>${text}<input type="password" name="${name}" autocomplete="${name === 'current' ? 'current-password' : 'new-password'}" minlength="${name === 'current' ? 1 : 12}" ${attrs}></label>`;
const form = (path, csrf, fields, content) => `<form method="post" action="${path}">${Object.entries({ csrf, ...fields }).map(([k, v]) => hidden(k, v)).join('')}
${content}</form>`;
const roleSelect = (selected) => `<label>Rôle<select name="role">${Object.entries(ROLES)
  .map(([v, t]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

export const loginPage = (message, version) => layout('Mes placements', `${version ? `<p class="version" title="Version de l’application">${esc(version)}</p>` : ''}${notice({ error: message })}
<form method="post" action="/login"><label>Identifiant<input name="user" autocomplete="username" required></label>
<label for="mdp">Mot de passe</label><div class="mdp"><input id="mdp" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
<button type="button" class="oeil" title="Afficher le mot de passe" aria-label="Afficher le mot de passe" aria-pressed="false" hidden>${EYE}</button></div><button>Se connecter</button></form><script src="/oeil.js" defer></script>`);

export function adminPage({ users, me, csrf, organismes, prets, version, alerts, ...messages }) {
  const cards = users.map(({ user, role }) => {
    const self = user === me;
    return `<fieldset><legend><strong>${esc(user)}</strong>${self ? ' (vous)' : ''} — ${ROLES[role]}</legend>
      ${self ? '<p><a href="/compte">Changer mon mot de passe</a></p>' : `
      ${form('/admin', csrf, { action: 'update', user }, `${roleSelect(role)}${password('password', 'Nouveau mot de passe (laisser vide pour ne pas changer)')}<button>Enregistrer</button>`)}
      ${form('/admin', csrf, { action: 'remove', user }, '<label><input type="checkbox" name="confirm" required> Je confirme la suppression</label><button>Supprimer</button>')}`}
    </fieldset>`;
  }).join('');
  return shell('Gestion utilisateurs', `${notice(messages)}
    <h2>Ajouter un utilisateur</h2>
    ${form('/admin', csrf, { action: 'create' }, `<label>Identifiant<input name="user" required maxlength="40" autocomplete="off"></label>
      ${password('password', 'Mot de passe (12 caractères minimum)', 'required')}
      ${roleSelect('lecteur')}
      <p>« Lecture seule » : voit tous les placements, sans pouvoir les modifier.</p>
      <button>Créer</button>`)}
    <h2>Utilisateurs</h2>${cards}`, '/admin', { isAdmin: true, organismes, prets, csrf, version, alerts });
}

export const accountPage = ({ csrf, isAdmin, organismes, prets, version, alerts, ...messages }) => shell('Mon mot de passe', `${notice(messages)}
${form('/compte', csrf, {}, `${password('current', 'Mot de passe actuel', 'required')}${password('password', 'Nouveau (12 caractères minimum)', 'required')}${password('again', 'Confirmation', 'required')}
<button>Changer</button>`)}`, '/compte', { isAdmin, organismes, prets, csrf, version, alerts });

const moment = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Paris' });
const COLUMNS = ['Événement', 'Identifiant', 'Adresse IP'];

/** Connexions et essais, les plus récents d'abord. */
export function activityPage({ entries, csrf, organismes, prets, version, alerts }) {
  const rows = entries.map((e) => ({ name: moment.format(new Date(e.at)), cells: [
    `<span${isFailure(e) ? ' class="neg"' : ''}>${esc(e.event[0].toUpperCase() + e.event.slice(1))}</span>`,
    e.user ? esc(e.user) : '<span class="muted">inconnu</span>', e.ip ? esc(e.ip) : '—',
  ].map((v) => [v]) }));
  const failures = entries.filter(isFailure).length;
  return shell('Activités', `<p class="muted">Connexions, essais refusés ou bloqués et changements de comptes : ${entries.length} événement(s), dont ${failures} échec(s).
    Sont conservés les ${EVENTS_MAX.toLocaleString('fr')} derniers événements et, à part, les ${FAILURES_MAX} derniers échecs. Un identifiant inconnu n’est pas recopié : on y tape parfois son mot de passe par erreur.</p>
    ${entries.length ? cardTable(['Date', ...COLUMNS], rows, { className: 'activite' }) : '<p>Aucun événement enregistré.</p>'}`,
  '/activites', { isAdmin: true, organismes, prets, csrf, version, alerts });
}
