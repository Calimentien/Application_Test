// Page « Exporter / Restaurer » : sauvegardes complètes ou d'un seul placement ou prêt.
import { toCsv } from './export.js';
import { esc, todayIso } from './format.js';
import { extract, isValidState, restorePart } from './store.js';

const $ = (id) => document.getElementById(id);

function download(data, name, format = 'json') {
  const link = document.createElement('a');
  const content = format === 'csv' ? toCsv(data) : JSON.stringify(data);
  link.href = URL.createObjectURL(new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json' }));
  link.download = `${name}-${todayIso()}.${format}`;
  link.click();
  URL.revokeObjectURL(link.href);
}

/** La liste déroulante « un seul placement ou prêt ». */
export function partChoices(organismes, loans) {
  const group = (title, kind, names) => (names.length ? `<optgroup label="${title}">${names.map((n) => `<option value="${esc(`${kind}:${n}`)}">${esc(n)}</option>`).join('')}</optgroup>` : '');
  return group('Placements', 'organisme', organismes) + group('Prêts', 'loan', loans);
}

/** Branche les boutons ; « app » donne l'état courant et les moyens de l'enregistrer. */
export function bindBackup(app, organismesOf) {
  $('backup').onclick = () => download(app.state(), 'placements');
  $('backup-part').onclick = () => {
    const [kind, ...rest] = $('part-choice').value.split(':');
    const name = rest.join(':');
    download(extract(app.state(), { [kind]: name }), `${kind === 'loan' ? 'pret' : 'placement'}-${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '_')}`, $('part-format').value);
  };
  $('restore').onchange = async (e) => {
    const [file] = e.target.files;
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!isValidState(data)) throw new Error();
      const state = app.state();
      if (data.partial) {
        const names = [...organismesOf(data), ...Object.keys(data.loans ?? {})];
        const existing = names.filter((n) => organismesOf(state).includes(n) || Object.hasOwn(state.loans ?? {}, n));
        if (!existing.length || confirm(`Remplacer les données de ${existing.join(', ')} par cette sauvegarde ?`)) {
          app.saveWithUndo(restorePart(state, data), `Restauré : ${names.join(', ')}.`);
        }
        return;
      }
      if (!app.hasData() || confirm('Remplacer les données actuelles par cette sauvegarde ?')) app.save(data);
    } catch {
      app.notify('Ce fichier n’est pas une sauvegarde valide.');
    }
  };
}
