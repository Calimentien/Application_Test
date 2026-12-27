// Lecture d'un fichier déposé : quel format, et quelles questions poser.
import readExcelFile from 'read-excel-file/browser';
import { isBienPreter, readBienPreter, ORGANISME as BIENPRETER } from './bienpreter.js';
import { askKnown, askProfile, askSheet } from './dialogs.js';
import { extractRecords, headersOf, signatureOf } from './import.js';
import { decodeText, parseCsv } from './parse.js';
import { isSwaper, isSwaperLoanList, readSwaper, ORGANISME as SWAPER } from './swaper.js';

async function readRows(file) {
  const buffer = await file.arrayBuffer();
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await readExcelFile(buffer, { worker: false });
    const index = sheets.length > 1 ? await askSheet(file.name, sheets.map((s) => s.sheet)) : 0;
    return index === null ? null : sheets[index].data;
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Ancien format .xls : ouvrez le fichier dans Excel et enregistrez-le en .xlsx ou en CSV.');
  return parseCsv(decodeText(buffer));
}

/** Renvoie { result, organisme, category, profile?, key? }, ou undefined si l'utilisateur annule. */
export async function readImport(file, state) {
  const rows = await readRows(file);
  if (!rows) return;
  // Format reconnu d'office : aucune question à poser.
  if (isBienPreter(rows)) return { result: readBienPreter(rows), organisme: BIENPRETER, category: 'Crowdlending' };
  if (isSwaper(rows)) {
    const known = state.placements[`${SWAPER}|${SWAPER}`]?.details?.operations;
    return { result: readSwaper(rows, known), organisme: SWAPER, category: 'Crowdlending' };
  }
  if (isSwaperLoanList(rows)) throw new Error('liste des prêts en cours Swaper : importez plutôt le relevé de compte (« Account statement »).');

  const candidates = Object.values(state.profiles).filter((p) => signatureOf(headersOf(rows, p.headerRow)) === p.signature);
  let profile = candidates[0];
  let date;
  let result = profile && extractRecords(rows, profile);
  // Plusieurs comptes peuvent exporter les mêmes colonnes : au moindre doute, on demande lequel.
  const certain = profile && candidates.length === 1 && profile.mapping.name >= 0
    && [...result.values, ...result.flows].some((r) => state.placements[r.id]);
  if (profile && !certain) {
    const choice = await askKnown(file.name, candidates);
    if (choice === null) return;
    profile = candidates[choice];
    result = profile && extractRecords(rows, profile);
  }
  // Format inconnu, sans date, ou nouveau type d'opération : on demande.
  if (!result || profile.mapping.date < 0 || result.unknownTypes.length) {
    const answer = await askProfile(file.name, rows, profile);
    if (!answer) return;
    ({ profile, date } = answer);
    result = extractRecords(rows, profile, date);
  }
  const { organisme, category, fixedName = '', signature } = profile;
  return { result, organisme, category, profile, key: `${signature}#${organisme}#${fixedName}` };
}
