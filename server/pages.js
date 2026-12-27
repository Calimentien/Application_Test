// Pages rendues par le serveur : connexion, administration, mot de passe. Aucun script.
import { readFileSync } from 'node:fs';
import { ROLES } from './auth.js';

// Même barre et même menu que l'application.
const SHELL = readFileSync(new URL('../src/shell.css', import.meta.url), 'utf8');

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

const layout = (title, content) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>:root{color-scheme:light dark}body{font:16px system-ui,sans-serif;max-width:320px;margin:15vh auto;padding:16px}${FORMS}</style></head>
<body><h1>${title}</h1>${content}</body></html>`;

const notice = ({ error, done }) => (error ? `<p class="erreur" role="alert">${esc(error)}</p>` : done ? `<p class="ok" role="status">${esc(done)}</p>` : '');
const hidden = (name, value) => `<input type="hidden" name="${name}" value="${esc(value)}">`;
const password = (name, text, attrs = '') => `<label>${text}<input type="password" name="${name}" autocomplete="${name === 'current' ? 'current-password' : 'new-password'}" minlength="${name === 'current' ? 1 : 12}" ${attrs}></label>`;
const roleSelect = (selected) => `<label>Rôle<select name="role">${Object.entries(ROLES)
  .map(([v, t]) => `<option value="${v}" ${v === selected ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;

export const loginPage = (message) => layout('Mes placements', `${notice({ error: message })}
<form method="post" action="/login"><label>Identifiant<input name="user" autocomplete="username" required></label>
<label>Mot de passe<input name="password" type="password" autocomplete="current-password" required></label><button>Se connecter</button></form>`);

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
