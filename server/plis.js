// Menu des pages du serveur : reprend les parties repliées dans l'application (même clés que src/fold.js).
for (const d of document.querySelectorAll('details[data-fold]')) {
  const key = `pli:${d.dataset.fold}`;
  const saved = localStorage.getItem(key);
  if (saved !== null) d.open = saved === '1';
  d.ontoggle = () => localStorage.setItem(key, d.open ? '1' : '0');
}
