// Page « Exporter / Restaurer » : sauvegardes complètes ou d'un seul placement ou prêt.
import { toCsv } from './export.js';
import { esc, todayIso } from './format.js';
import { nameOf, organismeCounts, organismesOf } from './banks.js';
import { extract, restorePart } from './store.js';
import { isValidState } from './validate.js';

const $ = (id) => document.getElementById(id);

function download(data, name, format = 'json') {
  const link = document.createElement('a');
  const content = format === 'csv' ? toCsv(data) : JSON.stringify(data);
  link.href = URL.createObjectURL(new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }));
  link.download = `${name}-${todayIso()}.${format}`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** La liste déroulante « un seul placement ou prêt ». loans : les prêts de l'état, par clé. */
export function partChoices(placements, loans) {
  const group = (title, kind, entries) => (entries.length ? `<optgroup label="${title}">${entries.map(([key, name]) => `<option value="${esc(`${kind}:${key}`)}">${esc(name)}</option>`).join('')}</optgroup>` : '');
  return group('Placements', 'organisme', organismeCounts(placements).map(([key, , title]) => [key, title]))
    + group('Prêts', 'loan', Object.entries(loans).map(([key, loan]) => [key, nameOf(loan)]));
}

async function readBackup(file) {
  try {
    const data = JSON.parse(await file.text());
    return isValidState(data) ? data : null;
  } catch { return null; }
}

/** Sauvegarde d'un seul placement ou prêt : le reste n'est pas touché. */
function restoreOne(app, data) {
  const state = app.state();
  const names = [...organismesOf(data), ...Object.values(data.loans ?? {}).map(nameOf)];
  const existing = [...organismesOf(data).filter((n) => organismesOf(state).includes(n)),
    ...Object.entries(data.loans ?? {}).filter(([key]) => Object.hasOwn(state.loans ?? {}, key)).map(([, loan]) => nameOf(loan))];
  if (existing.length && !confirm(`Remplacer les données de ${existing.join(', ')} par cette sauvegarde ?`)) return;
  app.saveWithUndo(restorePart(state, data), `Restauré : ${names.join(', ')}.`);
}

/** Branche les boutons ; « app » donne l'état courant et les moyens de l'enregistrer. */
export function bindBackup(app) {
  $('backup').onclick = () => download(app.state(), 'placements');
  $('backup-part').onclick = () => {
    const [kind, ...rest] = $('part-choice').value.split(':');
    const name = rest.join(':');
    const shown = kind === 'loan' ? nameOf(app.state().loans[name]) : name;
    const fileName = shown.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_');
    download(extract(app.state(), { [kind]: name }), `${kind === 'loan' ? 'pret' : 'placement'}-${fileName}`, $('part-format').value);
  };
  $('restore').onchange = async (e) => {
    const [file] = e.target.files;
    e.target.value = ''; // le même fichier pourra être choisi à nouveau
    if (!file) return;
    const data = await readBackup(file);
    if (!data) app.notify('Ce fichier n’est pas une sauvegarde valide.');
    else if (data.partial) restoreOne(app, data);
    else if (!app.hasData() || confirm('Remplacer les données actuelles par cette sauvegarde ?')) app.save(data);
  };
}
