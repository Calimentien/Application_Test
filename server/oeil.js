// Bouton « œil » : affiche ou masque le mot de passe saisi.
const champ = document.querySelector('input[name=password]');
const oeil = document.querySelector('.oeil');
oeil.hidden = false;
oeil.addEventListener('click', () => {
  const visible = champ.type === 'password';
  champ.type = visible ? 'text' : 'password';
  oeil.setAttribute('aria-pressed', String(visible));
  oeil.title = visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe';
  oeil.setAttribute('aria-label', oeil.title);
});
// Repasse en masqué avant l'envoi, pour que le navigateur traite bien un mot de passe.
champ.form.addEventListener('submit', () => { champ.type = 'password'; });
