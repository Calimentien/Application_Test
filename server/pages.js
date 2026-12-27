// Pages rendues par le serveur : connexion, administration, mot de passe. Aucun script.
import { ROLES } from './auth.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const layout = (title, content, width = 320) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title>
<style>:root{color-scheme:light dark}body{font:16px system-ui,sans-serif;max-width:${width}px;margin:6vh auto;padding:16px}input,select,button{font:inherit;box-sizing:border-box;padding:7px;margin:4px 0 10px;max-width:100%}label{display:block}label>input:not([type=checkbox]),label>select{display:block;width:100%}fieldset{border:1px solid GrayText;border-radius:8px;margin:0 0 14px;padding:12px}.ok{border-left:4px solid #008a17;padding-left:8px}.erreur{border-left:4px solid #c22f30;padding-left:8px}</style></head>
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
  return layout('Administration', `<p><a href="/">← Retour aux placements</a></p>${notice(messages)}
    <h2>Ajouter un utilisateur</h2>
    <form method="post" action="/admin">${hidden('csrf', csrf)}${hidden('action', 'create')}
      <label>Identifiant<input name="user" required maxlength="40" autocomplete="off"></label>
      ${password('password', 'Mot de passe (12 caractères minimum)', 'required')}
      ${roleSelect('lecteur')}
      <p>« Lecture seule » : voit tous les placements, sans pouvoir les modifier.</p>
      <button>Créer</button></form>
    <h2>Utilisateurs</h2>${cards}`, 480);
}

export const accountPage = ({ csrf, ...messages }) => layout('Mon mot de passe', `<p><a href="/">← Retour aux placements</a></p>${notice(messages)}
<form method="post" action="/compte">${hidden('csrf', csrf)}
${password('current', 'Mot de passe actuel', 'required')}${password('password', 'Nouveau (12 caractères minimum)', 'required')}${password('again', 'Confirmation', 'required')}
<button>Changer</button></form>`);
