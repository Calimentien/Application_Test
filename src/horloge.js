// Date et heure au milieu du bandeau, mises à jour à chaque minute. Aussi servi aux pages du serveur.
(() => {
  const clock = document.getElementById('clock');
  const header = clock.parentElement;
  const others = () => [...header.children].filter((e) => e !== clock && !e.matches('.spacer'));

  /** Vrai si la date, au milieu, ne touche aucun autre élément du bandeau. */
  const fits = () => {
    const middle = clock.getBoundingClientRect();
    return others().every((e) => {
      const box = e.getBoundingClientRect();
      return !box.width || box.right + 8 <= middle.left || box.left - 8 >= middle.right;
    });
  };

  // De la forme la plus complète à la plus étroite ; sans place (téléphone), la date est masquée.
  function paint() {
    const now = new Date();
    const time = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const long = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    clock.dateTime = now.toISOString();
    clock.hidden = false;
    for (const text of [`${long} · ${time}`, `${now.toLocaleDateString('fr-FR')}\n${time}`, time]) {
      clock.textContent = text;
      if (fits()) return;
    }
    clock.hidden = true;
  }

  const everyMinute = () => { paint(); setTimeout(everyMinute, 60000 - (Date.now() % 60000)); };
  everyMinute();
  // La place disponible change avec la fenêtre et avec le contenu du bandeau (nom d'utilisateur…).
  const watch = new ResizeObserver(() => requestAnimationFrame(paint));
  for (const element of [header, ...others()]) watch.observe(element);
  document.addEventListener('visibilitychange', paint); // un onglet en arrière-plan a pu prendre du retard
})();
