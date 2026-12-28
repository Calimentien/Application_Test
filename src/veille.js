// Déconnexion après 15 minutes sans activité. Chargé par l'application et par les pages du serveur.
(() => {
  const LIMIT = 15 * 60 * 1000;
  const KEY = 'activite'; // partagé entre onglets : un onglet oublié ne déconnecte pas celui qu'on utilise
  const headers = { 'X-App': 'placements' };
  let pinged = Date.now();
  let leaving = false;
  localStorage.setItem(KEY, Date.now());

  async function check() {
    if (leaving || Date.now() - Number(localStorage.getItem(KEY)) < LIMIT) return leaving;
    leaving = true;
    document.body.hidden = true; // les montants disparaissent tout de suite
    await fetch('/api/logout', { method: 'POST', headers }).catch(() => {});
    location.assign('/login?inactif');
    return true;
  }

  function active() {
    // D'abord vérifier : au réveil de l'ordinateur, le premier geste ne doit pas prolonger une session périmée.
    if (Date.now() - Number(localStorage.getItem(KEY)) >= LIMIT) { check(); return; }
    localStorage.setItem(KEY, Date.now());
    // Le serveur compte aussi l'inactivité : on lui signale qu'on est là, au plus une fois par minute.
    if (Date.now() - pinged >= 60 * 1000) { pinged = Date.now(); fetch('/api/me', { headers }).catch(() => {}); }
  }

  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) {
    window.addEventListener(type, active, { passive: true, capture: true });
  }
  document.addEventListener('visibilitychange', check);
  setInterval(check, 5000);
})();
