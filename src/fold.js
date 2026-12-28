// Parties repliables : le choix est retenu dans ce navigateur.
export function isOpen(key, byDefault) {
  const saved = localStorage.getItem(`pli:${key}`);
  return saved === null ? byDefault : saved === '1';
}

const remember = (key, open) => localStorage.setItem(`pli:${key}`, open ? '1' : '0');

export function bindFolds(root) {
  // Boutons qui replient des lignes de tableau : <details> ne peut pas entourer des lignes.
  for (const button of root.querySelectorAll('button[data-fold]')) {
    button.onclick = () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', open);
      for (const row of root.querySelectorAll('tr[data-group]')) if (row.dataset.group === button.dataset.fold) row.hidden = !open;
      remember(button.dataset.fold, open);
    };
  }
  for (const d of root.querySelectorAll('details[data-fold]')) {
    d.ontoggle = () => remember(d.dataset.fold, d.open);
  }
}

/**
 * Champs qui filtrent un tableau : « #préfixe-nom » règle filters[nom], puis seule la zone du tableau est redessinée,
 * pour ne pas perdre la saisie en cours. table : renvoie le HTML du tableau filtré.
 */
export function bindFilters(root, prefix, filters, zone, table) {
  for (const name of Object.keys(filters)) {
    const control = root.querySelector(`#${prefix}-${name}`);
    control.oninput = () => {
      filters[name] = control.value;
      root.querySelector(zone).innerHTML = table();
      bindFolds(root.querySelector(zone)); // les groupes restent repliables après un filtrage
    };
  }
}
