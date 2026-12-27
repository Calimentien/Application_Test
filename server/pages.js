// Pages rendues par le serveur : connexion, administration, mot de passe. Seul script : l’œil du mot de passe.
import { readFileSync } from 'node:fs';
import { ROLES } from './auth.js';

// Même barre et même menu que l'application.
const SHELL = readFileSync(new URL('../src/shell.css', import.meta.url), 'utf8');

// Paysage original (dessin vectoriel), servi avant connexion.
export const BACKGROUND = readFileSync(new URL('./fond.svg', import.meta.url));
export const EYE_SCRIPT = readFileSync(new URL('./oeil.js', import.meta.url));

const shell = (title, content, current, isAdmin) => {
  const item = (href, text) => `<a href="${href}" ${href === current ? 'aria-current="page"' : ''}>${text}</a>`;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} — Mes placements</title>
<style>:root{color-scheme:light dark;--surface:#fff;--ink:#191919;--ink-2:#666;--grid:#e7e7e7;--border:rgba(11,11,11,.12)}@media(prefers-color-scheme:dark){:root{--surface:#191919;--ink:#efefef;--ink-2:#9c9c9c;--grid:#303030;--border:rgba(255,255,255,.12)}}
body{margin:0;font:15px system-ui,sans-serif;background:var(--surface);color:var(--ink)}main{flex:1;min-width:0;max-width:520px;padding:16px 20px}${SHELL}
@media(max-width:800px){.layout{display:block}.sidebar{display:block;position:static;width:auto;height:auto;box-shadow:none}}${FORMS}</style></head>
<body><header class="topbar"><a class="brand" href="/">📈 Mes placements</a></header><div class="layout">
<nav class="sidebar" aria-label="Menu principal">${item('/#/accueil', 'Accueil')}${item('/#/comparaison', 'Comparaison')}${item('/#/placements', 'Placements')}
<div class="group">Compte</div>${isAdmin ? item('/admin', 'Administration') : ''}${item('/compte', 'Mon mot de passe')}</nav>
<main><h1>${title}</h1>${content}</main></div></body></html>`;
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const FORMS = 'input,select,button{font:inherit;box-sizing:border-box;padding:7px;margin:4px 0 10px;max-width:100%}label{display:block}label>input:not([type=checkbox]),label>select{display:block;width:100%}fieldset{border:1px solid GrayText;border-radius:8px;margin:0 0 14px;padding:12px}.ok{border-left:4px solid #008a17;padding-left:8px}.erreur{border-left:4px solid #c22f30;padding-left:8px}';

const EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="barre" d="M4 3l16 18"/></svg>';

// Écran de connexion : le formulaire posé sur un paysage.
const layout = (title, content) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>:root{color-scheme:light dark;--card:rgba(255,255,255,.9);--ink:#191919}@media(prefers-color-scheme:dark){:root{--card:rgba(20,24,30,.86);--ink:#efefef}}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;font:16px system-ui,sans-serif;background:#2b5f94 url(/fond.svg) center/cover no-repeat fixed;color:var(--ink)}
main{width:100%;max-width:340px;padding:8px 26px 18px;border-radius:14px;background:var(--card);box-shadow:0 12px 40px rgba(0,0,0,.35)}button{width:100%;margin-top:6px}label>input{margin-bottom:10px}.mdp{position:relative;margin:4px 0 10px}.mdp input{width:100%;margin:0;padding-right:44px}.mdp .oeil{position:absolute;right:0;top:0;bottom:0;width:42px;margin:0;padding:0;display:flex;align-items:center;justify-content:center;background:none;border:0;color:inherit;cursor:pointer}.mdp .oeil[hidden]{display:none}.oeil[aria-pressed=false] .barre{display:none}${FORMS}</style></head>
<body><main><h1>${title}</h1>${content}</main></body></html>`;

const notice = ({ error, done }) => (error ? `<p class="erreur" role="alert">${esc(error)}</p>` : done ? `<p class="ok" role="status">${esc(done)}</p>` : '');
const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
const password = (name, text, attrs = '') => `<label>${text}<input type="password" name="${name}" autocomplete="${name === 'current' ? 'current-password' : 'new-password'}" minlength="${name === 'current' ? 1 : 12}" ${attrs}></label>`;
const roleSelect = (selected) => `<label>Rôle<select name="role">${Object.entries(ROLES)
  .map(([v, t]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

export const loginPage = (message) => layout('Mes placements', `${notice({ error: message })}
<form method="post" action="/login"><label>Identifiant<input name="user" autocomplete="username" required></label>
<label for="mdp">Mot de passe</label><div class="mdp"><input id="mdp" name="password" type="password" autocomplete="current-password" autocapitalize="off" spellcheck="false" required>
<button type="button" class="oeil" title="Afficher le mot de passe" aria-label="Afficher le mot de passe" aria-pressed="false" hidden>${EYE}</button></div><button>Se connecter</button></form><script src="/oeil.js" defer></script>`);

export function adminPage({ users, me, csrf, ...messages }) {
  const cards = users.map(({ user, role }) => {
    const self = user === me;
    return `<fieldset><legend><strong>${esc(user)}</strong>${self ? ' (vous)' : ''} — ${ROLES[role]}</legend>
      <form method="post" action="/admin">${hidden('csrf', csrf)}${hidden('action', 'update')}${hidden('user', user)}
        ${self ? '' : `${roleSelect(role)}${password('password', 'Nouveau mot de passe (laisser vide pour ne pas changer)')}<button>Enregistrer</button>`}
      </form>
      ${self ? '<p><a href="/compte">Changer mon mot de passe</a></p>' : `<form method="post" action="/admin">${hidden('csrf', csrf)}${hidden('action', 'remove')}${hidden('user', user)}
        <label><input type="checkbox" name="confirm" required> Je confirme la suppression</label><button>Supprimer</button></form>`}
    </fieldset>`;
  }).join('');
  return shell('Administration', `${notice(messages)}
    <h2>Ajouter un utilisateur</h2>
    <form method="post" action="/admin">${hidden('csrf', csrf)}${hidden('action', 'create')}
      <label>Identifiant<input name="user" required maxlength="40" autocomplete="off"></label>
      ${password('password', 'Mot de passe (12 caractères minimum)', 'required')}
      ${roleSelect('lecteur')}
      <p>« Lecture seule » : voit tous les placements, sans pouvoir les modifier.</p>
      <button>Créer</button></form>
    <h2>Utilisateurs</h2>${cards}`, '/admin', true);
}

export const accountPage = ({ csrf, isAdmin, ...messages }) => shell('Mon mot de passe', `${notice(messages)}
<form method="post" action="/compte">${hidden('csrf', csrf)}
${password('current', 'Mot de passe actuel', 'required')}${password('password', 'Nouveau (12 caractères minimum)', 'required')}${password('again', 'Confirmation', 'required')}
<button>Changer</button></form>`, '/compte', isAdmin);
