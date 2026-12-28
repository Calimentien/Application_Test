// Pages du compte rendues par le serveur : utilisateurs, activités, mot de passe.
import { staleData } from '../src/alerts.js';
import { organismeCounts } from '../src/banks.js';
import { AccountError } from './auth.js';
import { HTML, TEXT, readForm } from './http.js';
import { accountPage, activityPage, adminPage } from './pages.js';

/** auth : comptes et sessions ; loadState : l'état enregistré, pour le menu ; appVersion : la version affichée. */
export function createAccounts({ auth, loadState, appVersion }) {
  async function changePassword(form, { token }) {
    if (form.get('password') !== form.get('again')) throw new AccountError('Les deux saisies diffèrent.');
    await auth.changeOwnPassword(token, form.get('current') ?? '', form.get('password') ?? '');
    return 'Mot de passe changé.';
  }

  const userActions = {
    async update(user, form) {
      await auth.update(user, { password: form.get('password') ?? '', role: form.get('role') });
      return `Utilisateur « ${user} » mis à jour.`;
    },
    async remove(user, form) {
      if (!form.get('confirm')) throw new AccountError('Action non confirmée.');
      await auth.remove(user);
      return `Utilisateur « ${user} » supprimé.`;
    },
  };

  async function manageUser(form, { me }) {
    const action = form.get('action');
    const user = form.get('user') ?? '';
    if (action === 'create') {
      await auth.create(user, form.get('password') ?? '', form.get('role'));
      return `Utilisateur « ${user} » créé.`;
    }
    if (user.toLocaleLowerCase('fr') === me.user.toLocaleLowerCase('fr')) {
      throw new AccountError('Vous ne pouvez pas modifier ni supprimer votre propre compte ici.');
    }
    if (!Object.hasOwn(userActions, action ?? '')) throw new AccountError('Action non confirmée.');
    return userActions[action](user, form);
  }

  /** submit : ce que fait le formulaire de la page, qui renvoie le message de confirmation. */
  const pages = {
    '/admin': { adminOnly: true, submit: manageUser, render: async (common, me) => adminPage({ users: await auth.list(), me: me.user, ...common }) },
    '/activites': { adminOnly: true, render: async (common) => activityPage({ entries: await auth.activity(), ...common }) },
    '/compte': { submit: changePassword, render: async (common, me) => accountPage({ isAdmin: me.role === 'admin', ...common }) },
  };

  async function show(send, page, me, status, message) {
    const state = await loadState();
    const common = {
      csrf: me.csrf, organismes: organismeCounts(state.placements), prets: state.loans ?? {},
      alerts: staleData(state), version: await appVersion(), ...message,
    };
    return send(status, await page.render(common, me), HTML);
  }

  return {
    has: (pathname) => Object.hasOwn(pages, pathname),
    async handle({ req, send, pathname, me, token }) {
      const page = pages[pathname];
      if (page.adminOnly && me.role !== 'admin') return send(403, 'Réservé à l’administrateur.', TEXT);
      if (req.method !== 'POST' || !page.submit) return show(send, page, me, 200);
      const form = await readForm(req);
      // Jeton propre à la session : un autre site ne peut pas soumettre ces formulaires à votre place.
      if (form.get('csrf') !== me.csrf) return send(403, 'Formulaire périmé : rechargez la page.', TEXT);
      try {
        const done = await page.submit(form, { me, token });
        return await show(send, page, me, 200, { done });
      } catch (error) {
        if (!(error instanceof AccountError)) throw error;
        return show(send, page, me, 400, { error: error.message });
      }
    },
  };
}
