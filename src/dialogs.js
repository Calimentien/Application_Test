import { holderOf, nameOf } from './banks.js';
import { CATEGORIES, KINDS, extractRecords, findHeaderRow, guessKind, guessMapping, headersOf, signatureOf, typeValues } from './import.js';
import { parseDate, parseNumber } from './parse.js';
import { day, esc, eur, todayIso as today } from './format.js';
import { siteUrl } from './links.js';

const dialog = () => document.getElementById('dialog');
const options = (list, selected) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(selected) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const field = (text, control) => `<label class="field"><span>${text}</span>${control}</label>`;

function open(html, onSubmit) {
  const d = dialog();
  d.innerHTML = `<form method="dialog">${html}<p class="neg" id="error"></p>
    <div class="buttons"><button type="button" id="cancel">Annuler</button><button class="primary" id="ok">Valider</button></div></form>`;
  return new Promise((resolve) => {
    let result = null;
    d.querySelector('#cancel').onclick = () => d.close();
    d.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const out = onSubmit();
      if (typeof out === 'string') d.querySelector('#error').textContent = out;
      else { result = out; d.close(); }
    };
    d.onclose = () => resolve(result);
    d.showModal();
  });
}

/** Demande comment lire un nouveau format de fichier. Renvoie { profile, date } ou null. */
export function askProfile(fileName, rows, previous) {
  let headerRow = previous?.headerRow ?? findHeaderRow(rows);
  let headers = headersOf(rows, headerRow);
  let mapping = previous?.mapping ?? guessMapping(headers);
  const d = dialog();

  const columns = (selected) => options([[-1, '— aucune —'], ...headers.map((h, i) => [i, h])], selected);
  const typeFields = () => typeValues(rows, headerRow, mapping.type).map(({ key, label }) =>
    field(`« ${esc(label)} »`, `<select data-type="${esc(key)}">${options(Object.entries(KINDS), previous?.typeMap?.[key] ?? defaultKind(label))}</select>`)).join('');
  // Si le fichier donne le solde, les intérêts y sont déjà : les compter en plus doublerait le gain.
  const defaultKind = (label) => (mapping.value >= 0 && guessKind(label) === 'revenu' ? 'ignorer' : guessKind(label));
  const preview = () => `<div class="table-wrap"><table><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr>
    ${rows.slice(headerRow + 1, headerRow + 4).map((r) => `<tr>${headers.map((_, i) => `<td>${esc(r[i] instanceof Date ? day(parseDate(r[i])) : r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table></div>`;

  const body = () => `<h2>Nouveau format : ${esc(fileName)}</h2>
    <p class="muted">À renseigner une seule fois : les prochains fichiers de ce format seront importés automatiquement.</p>
    ${field('Organisme', `<input type="text" id="organisme" required value="${esc(previous?.organisme ?? '')}">`)}
    ${field('Type de placement', `<select id="category">${options(CATEGORIES.map((c) => [c, c]), previous?.category ?? CATEGORIES[0])}</select>`)}
    ${field('Ligne des en-têtes', `<input type="number" id="headerRow" min="1" max="${rows.length}" value="${headerRow + 1}">`)}
    ${preview()}
    ${field('Colonne date', `<select data-map="date">${columns(mapping.date)}</select>`)}
    ${mapping.date < 0 ? field('Date des valeurs du fichier', `<input type="date" id="date" value="${today()}">`) : ''}
    ${field('Colonne nom du placement', `<select data-map="name">${columns(mapping.name)}</select>`)}
    ${mapping.name < 0 ? field('Nom du placement', `<input type="text" id="fixedName" value="${esc(previous?.fixedName ?? '')}" placeholder="ex. PEA, Livret A">`) : ''}
    ${field('Colonne valeur / solde', `<select data-map="value">${columns(mapping.value)}</select>`)}
    ${field('Colonne montant d’opération', `<select data-map="amount">${columns(mapping.amount)}</select>`)}
    ${field('Colonne type d’opération', `<select data-map="type">${columns(mapping.type)}</select>`)}
    ${mapping.type < 0 && mapping.amount >= 0 ? field('Les montants sont des', `<select id="amountKind">${options(Object.entries(KINDS), previous?.amountKind ?? 'versement')}</select>`) : ''}
    ${mapping.type >= 0 ? `<p class="muted">Signification de chaque type d’opération (les intérêts restés sur le compte sont déjà dans sa valeur : « Ignorer ») :</p>${typeFields()}` : ''}`;

  const read = () => {
    const get = (id) => d.querySelector(`#${id}`)?.value.trim();
    const typeMap = { ...previous?.typeMap };
    for (const el of d.querySelectorAll('[data-type]')) typeMap[el.dataset.type] = el.value;
    return {
      date: get('date'),
      profile: {
        organisme: get('organisme'), category: get('category'), headerRow, mapping, typeMap,
        fixedName: get('fixedName'), amountKind: get('amountKind'), signature: signatureOf(headers),
      },
    };
  };

  const promise = open(`<div id="body">${body()}</div>`, () => {
    const out = read();
    if (!out.profile.organisme) return 'Indiquez le nom de l’organisme.';
    const { values, flows } = extractRecords(rows, out.profile, out.date);
    if (!values.length && !flows.length) return 'Aucune donnée lisible avec ces réglages : vérifiez les colonnes date, valeur et montant.';
    return out;
  });

  // Toute modification de structure redessine le formulaire en conservant les saisies.
  const onChange = (e) => {
    if (!e.target.dataset.map && e.target.id !== 'headerRow') return;
    previous = { ...previous, ...read().profile };
    if (e.target.id === 'headerRow') {
      headerRow = Math.max(0, Math.min(rows.length - 1, e.target.value - 1));
      headers = headersOf(rows, headerRow);
      mapping = guessMapping(headers);
    } else {
      mapping = { ...mapping, [e.target.dataset.map]: +e.target.value };
    }
    d.querySelector('#body').innerHTML = body();
  };
  d.addEventListener('change', onChange);
  promise.then(() => { d.removeEventListener('change', onChange); d.innerHTML = ''; });
  return promise;
}

/** Renvoie l'index du compte choisi, profiles.length pour un nouveau, ou null si annulé. */
export function askKnown(fileName, profiles) {
  const list = profiles.map((p, i) => [i, p.fixedName ? `${p.organisme} · ${p.fixedName}` : p.organisme]);
  return open(`<h2>${esc(fileName)}</h2>
    ${field('Ce fichier concerne', `<select id="known">${options([...list, [profiles.length, 'Un autre organisme ou compte…']], 0)}</select>`)}`,
  () => +dialog().querySelector('#known').value);
}

/** Le second fichier d’un import en deux fichiers ; le premier est rappelé, et ne peut pas être choisi à nouveau. */
export function askFile(fileName, text, accept = '.csv,.xlsx') {
  return open(`<h2>Second fichier demandé</h2><p>Premier fichier déjà reçu : <strong>${esc(fileName)}</strong></p><p>${esc(text)}</p>${field('Second fichier', `<input type="file" id="second" accept="${accept}">`)}`,
    () => {
      const file = dialog().querySelector('#second').files[0];
      if (!file) return 'Choisissez le fichier, ou annulez l’import.';
      return file.name === fileName ? `« ${fileName} » est le premier fichier : choisissez l’autre.` : file;
    });
}

/** La date des valeurs d’un fichier qui ne la contient pas. */
export function askDate(fileName, suggestion) {
  return open(`<h2>${esc(fileName)}</h2><p>Ce fichier ne contient pas la date de ses valeurs. Indiquez le jour où vous l’avez exporté.</p>${field('Date des valeurs', `<input type="date" id="day" max="${today()}" value="${suggestion}">`)}`,
    () => {
      const { value } = dialog().querySelector('#day');
      return value && value <= today() ? { date: value } : 'Indiquez une date, au plus tard aujourd’hui.'; // un texte serait un message d’erreur
    });
}

export function askSheet(fileName, names) {
  return open(`<h2>${esc(fileName)}</h2>${field('Feuille à importer', `<select id="sheet">${options(names.map((n, i) => [i, n]), 0)}</select>`)}`,
    () => +dialog().querySelector('#sheet').value);
}

export function askLoan(fileName, suggestion, organisme = '') {
  return open(`<h2>${esc(fileName)}</h2><p class="muted">Échéancier de prêt reconnu. Un prêt déjà enregistré sous ce nom sera remplacé.</p>
    ${field('Nom du prêt', `<input type="text" id="loan" maxlength="60" value="${esc(suggestion)}">`)}
    ${field('Organisme prêteur (facultatif)', `<input type="text" id="lender" maxlength="60" value="${esc(organisme)}">`)}`,
  () => {
    const name = dialog().querySelector('#loan').value.trim();
    const lender = dialog().querySelector('#lender').value.trim();
    return name && name !== '__proto__' ? { name, organisme: lender || undefined } : 'Donnez un nom à ce prêt.';
  });
}

/** Nouveau nom affiché : { name }, ou null. « taken » dit si un nom est déjà utilisé. */
export function askName(what, current, original, taken) {
  return open(`<h2>Renommer ${what}</h2>
    ${field('Nom', `<input type="text" id="libelle" maxlength="60" value="${esc(current)}">`)}
    <p class="muted">Nom dans les fichiers : ${esc(original)}. Laissez vide pour le reprendre.</p>`, () => {
    const name = dialog().querySelector('#libelle').value.trim() || original;
    return name !== original && taken(name) ? 'Ce nom est déjà utilisé.' : { name };
  });
}

/** L'adresse du site d'un organisme : { url } (vide pour la retirer), ou null. */
export function askSite(organisme, current = '') {
  return open(`<h2>Site web de ${esc(organisme)}</h2>
    ${field('Adresse', `<input type="text" id="site" inputmode="url" autocomplete="off" maxlength="500" value="${esc(current)}" placeholder="https://…">`)}
    <p class="muted">Copiez l’adresse depuis votre navigateur. Elle sert à tous les placements et prêts de cet organisme ; laissez vide pour la retirer.</p>`, () => {
    const text = dialog().querySelector('#site').value.trim();
    const url = text && siteUrl(text);
    return text && !url ? 'Cette adresse n’est pas acceptée : elle doit commencer par https://.' : { url };
  });
}

/** La saisie complète, ou le message de ce qui manque. */
function manualEntry({ organisme, name, category, date, value, paid }) {
  if (!organisme) return 'Indiquez l’organisme.';
  if (!date) return 'Indiquez la date.';
  if (value === null && paid === null) return 'Indiquez une valeur ou un versement.';
  const base = { id: `${organisme}|${name}`, organisme, name, date };
  return {
    category,
    values: value === null ? [] : [{ ...base, value }],
    flows: paid === null ? [] : [{ ...base, kind: paid < 0 ? 'retrait' : 'versement', amount: Math.abs(paid) }],
    summary: `${name} : ${eur(value ?? paid)}`,
  };
}

export function askValue(placements) {
  const list = placements.map((p) => [p.id, `${holderOf(p)} · ${nameOf(p)}`]);
  return open(`<h2>Saisir une valeur</h2>
    ${field('Placement', `<select id="id">${options([...list, ['', 'Nouveau placement…']], list[0]?.[0] ?? '')}</select>`)}
    <p class="muted">Pour un nouveau placement, renseignez les trois champs suivants.</p>
    ${field('Organisme', '<input type="text" id="organisme">')}
    ${field('Nom', '<input type="text" id="name">')}
    ${field('Type', `<select id="category">${options(CATEGORIES.map((c) => [c, c]), CATEGORIES[0])}</select>`)}
    ${field('Date', `<input type="date" id="date" value="${today()}">`)}
    ${field('Valeur (€)', '<input type="text" id="value" inputmode="decimal">')}
    ${field('Versé à cette date (€, facultatif)', '<input type="text" id="paid" inputmode="decimal">')}`, () => {
    const get = (id) => dialog().querySelector(`#${id}`).value.trim();
    const organisme = get('organisme');
    const typed = get('name') || organisme;
    // Un placement renommé se retrouve aussi par son nom affiché, pour ne pas en créer un double.
    const { organisme: owner, name, category } = placements.find((p) => p.id === get('id'))
      ?? placements.find((p) => holderOf(p) === organisme && nameOf(p) === typed)
      ?? { organisme, name: typed, category: get('category') };
    return manualEntry({
      organisme: owner, name, category, date: get('date'), value: parseNumber(get('value')), paid: parseNumber(get('paid')),
    });
  });
}
