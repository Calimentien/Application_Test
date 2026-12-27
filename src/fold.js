// Parties repliables : le choix est retenu dans ce navigateur.
export function isOpen(key, byDefault) {
  const saved = localStorage.getItem(`pli:${key}`);
  return saved === null ? byDefault : saved === '1';
}

export function bindFolds(root) {
  for (const d of root.querySelectorAll('details[data-fold]')) {
    d.ontoggle = () => localStorage.setItem(`pli:${d.dataset.fold}`, d.open ? '1' : '0');
  }
}
