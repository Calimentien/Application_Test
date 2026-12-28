// Lecture d'un fichier déposé : quel format, et quelles questions poser.
import readExcelFile from 'read-excel-file/browser';
import { FORMATS, refusal } from './formats/index.js';
import { askDate, askFile, askKnown, askLoan, askProfile, askSheet } from './dialogs.js';
import { extractRecords, headersOf, signatureOf } from './import.js';
import { decodeText, parseCsv } from './parse.js';
import { isSchedule, readSchedule } from './loans.js';

/** quiet : ne rien demander, pour reconnaître un fichier sans déranger. */
async function readRows(file, quiet = false) {
  const buffer = await file.arrayBuffer();
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await readExcelFile(buffer, { worker: false });
    const format = FORMATS.find((f) => f.workbook && f.matches(sheets));
    if (format) return { format, sheets };
    // Un classeur de prêt a aussi des feuilles de synthèse : celle de l'échéancier se reconnaît seule.
    const schedule = sheets.find((s) => isSchedule(s.data));
    if (schedule) return schedule.data;
    const index = sheets.length > 1 && !quiet ? await askSheet(file.name, sheets.map((s) => s.sheet)) : 0;
    return index === null ? null : sheets[index].data;
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Ancien format .xls : ouvrez le fichier dans Excel et enregistrez-le en .xlsx ou en CSV.');
  return parseCsv(decodeText(buffer));
}

/** Les relevés d'opérations complètent ce qui a déjà été importé ; les autres moteurs l'ignorent. */
function recognised({ organisme, category, read, name }, rows, state, file) {
  const known = state.placements[`${organisme}|${name?.(rows) ?? organisme}`]?.details?.operations;
  return { result: read(rows, known, file), organisme, category };
}

function requireExcel(format, file) {
  if (format.excelOnly && !/\.xlsx$/i.test(file.name)) {
    throw new Error(`import refusé : le ${format.pair} s’importe uniquement avec des fichiers Excel (.xlsx), pas avec « ${file.name} ».`);
  }
}

/** Un format en deux fichiers : le second est pris parmi ceux déposés, sinon demandé. Sans lui, rien n’est importé. */
async function pairedImport(format, rows, file, batch) {
  const other = FORMATS.find((f) => f.pair === format.pair && f !== format);
  const rowsOf = (candidate) => readRows(candidate, true)
    .then((found) => (Array.isArray(found) && other.matches(found) ? found : null), () => null);
  let second;
  let secondRows;
  for (const candidate of batch) {
    secondRows = await rowsOf(candidate);
    if (!secondRows) continue;
    [second] = batch.splice(batch.indexOf(candidate), 1);
    break;
  }
  if (second) requireExcel(other, second);
  if (!second) {
    second = await askFile(file.name, `C’est ${format.part}. Le ${format.pair} s’importe en deux fichiers : ajoutez maintenant ${other.part}.`, other.excelOnly ? '.xlsx' : undefined);
    if (!second) throw new Error(`import refusé : le ${format.pair} demande aussi ${other.part}.`);
    requireExcel(other, second);
    secondRows = await rowsOf(second);
    if (!secondRows) throw new Error(`import refusé : « ${second.name} » n’est pas ${other.part} du ${format.pair}.`);
  }
  const read = async (part, found, { name, lastModified }) => {
    if (!part.needsDate?.(name)) return part.read(found, undefined, name);
    // Proposée : la date du fichier sur l’ordinateur, souvent celle de son téléchargement.
    const answer = await askDate(name, new Date(lastModified).toLocaleDateString('sv-SE'));
    if (!answer) throw new Error('import refusé : la date des positions est nécessaire.');
    return part.read(found, undefined, name, answer.date);
  };
  const parts = [await read(format, rows, file), await read(other, secondRows, second)];
  const all = (key) => parts.flatMap((p) => p[key]);
  const { organisme, category } = format;
  return { result: { values: all('values'), flows: all('flows'), skipped: 0 }, organisme, category, files: [file, second] };
}

/** Renvoie { loan }, ou { result, organisme, category, files?, profile?, key? }, ou undefined si l'utilisateur annule. */
export async function readImport(file, state, batch = []) {
  const rows = await readRows(file);
  if (!rows) return;
  if (rows.format) return recognised(rows.format, rows.sheets, state, file.name);
  if (isSchedule(rows)) {
    const schedule = readSchedule(rows);
    const known = Object.keys(state.loans ?? {});
    const suggestion = known.length === 1 ? known[0] : 'Prêt immobilier';
    const answer = await askLoan(file.name, suggestion, state.loans?.[suggestion]?.organisme);
    return answer && { loan: { ...answer, schedule } };
  }
  // Format reconnu d'office : aucune question à poser.
  const format = FORMATS.find((f) => !f.workbook && f.matches(rows));
  if (format?.pair) {
    requireExcel(format, file);
    return pairedImport(format, rows, file, batch);
  }
  if (format) return recognised(format, rows, state, file.name);
  const refused = refusal(rows);
  if (refused) throw new Error(refused);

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
