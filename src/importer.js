// Lecture d'un fichier déposé : quel format, et quelles questions poser.
import { nameOf } from './banks.js';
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

/** Le contenu d'un fichier s'il est bien du format attendu, sinon null. Ne pose aucune question. */
async function rowsIf(format, file) {
  try {
    const rows = await readRows(file, true);
    return Array.isArray(rows) && format.matches(rows) ? rows : null;
  } catch { return null; }
}

/** Le second fichier parmi ceux déposés ensemble ; il est alors retiré de la liste d'attente. */
async function secondInBatch(format, batch) {
  for (const file of batch) {
    const rows = await rowsIf(format, file);
    if (!rows) continue;
    batch.splice(batch.indexOf(file), 1);
    requireExcel(format, file);
    return { file, rows };
  }
  return null;
}

async function askSecond(format, first, other) {
  const file = await askFile(first.name, `C’est ${format.part}. Le ${format.pair} s’importe en deux fichiers : ajoutez maintenant ${other.part}.`, other.excelOnly ? '.xlsx' : undefined);
  if (!file) throw new Error(`import refusé : le ${format.pair} demande aussi ${other.part}.`);
  requireExcel(other, file);
  const rows = await rowsIf(other, file);
  if (!rows) throw new Error(`import refusé : « ${file.name} » n’est pas ${other.part} du ${format.pair}.`);
  return { file, rows };
}

async function readPart(format, { file, rows }) {
  if (!format.needsDate?.(file.name)) return format.read(rows, undefined, file.name);
  // Proposée : la date du fichier sur l’ordinateur, souvent celle de son téléchargement.
  const answer = await askDate(file.name, new Date(file.lastModified).toLocaleDateString('sv-SE'));
  if (!answer) throw new Error('import refusé : la date des positions est nécessaire.');
  return format.read(rows, undefined, file.name, answer.date);
}

/** Un format en deux fichiers : le second est pris parmi ceux déposés, sinon demandé. Sans lui, rien n’est importé. */
async function pairedImport(format, rows, file, batch) {
  requireExcel(format, file);
  const other = FORMATS.find((f) => f.pair === format.pair && f !== format);
  const second = await secondInBatch(other, batch) ?? await askSecond(format, file, other);
  const parts = [await readPart(format, { file, rows }), await readPart(other, second)];
  const all = (key) => parts.flatMap((p) => p[key]);
  const { organisme, category } = format;
  return { result: { values: all('values'), flows: all('flows'), skipped: 0 }, organisme, category, files: [file, second.file] };
}

async function loanImport(rows, file, loans = {}) {
  const schedule = readSchedule(rows);
  const names = Object.keys(loans);
  const suggestion = names.length === 1 ? names[0] : 'Prêt immobilier';
  const known = loans[suggestion]; // un prêt renommé est proposé sous son nom affiché
  const answer = await askLoan(file.name, known ? nameOf(known) : suggestion, known?.organisme);
  return answer && { loan: { ...answer, schedule } };
}

/** La description déjà enregistrée pour ces colonnes : { profile }, profile absent s'il est à créer ; null si annulé. */
async function knownProfile(rows, file, state) {
  const candidates = Object.values(state.profiles).filter((p) => signatureOf(headersOf(rows, p.headerRow)) === p.signature);
  if (!candidates.length) return {};
  // Plusieurs comptes peuvent exporter les mêmes colonnes : au moindre doute, on demande lequel.
  if (candidates.length === 1 && candidates[0].mapping.name >= 0) {
    const [profile] = candidates;
    const { values, flows } = extractRecords(rows, profile);
    if ([...values, ...flows].some((r) => state.placements[r.id])) return { profile };
  }
  const choice = await askKnown(file.name, candidates);
  return choice === null ? null : { profile: candidates[choice] };
}

/** Un format décrit par l'utilisateur, la première fois ou s'il manque une information (date, type d'opération). */
async function describedImport(rows, file, state) {
  const known = await knownProfile(rows, file, state);
  if (!known) return null;
  let { profile } = known;
  let result = profile && extractRecords(rows, profile);
  if (!result || profile.mapping.date < 0 || result.unknownTypes.length) {
    const answer = await askProfile(file.name, rows, profile);
    if (!answer) return null;
    profile = answer.profile;
    result = extractRecords(rows, profile, answer.date);
  }
  const { organisme, category, fixedName = '', signature } = profile;
  return { result, organisme, category, profile, key: `${signature}#${organisme}#${fixedName}` };
}

/** Renvoie { loan }, ou { result, organisme, category, files?, profile?, key? }, ou null si l'utilisateur annule. */
export async function readImport(file, state, batch = []) {
  const rows = await readRows(file);
  if (!rows) return null;
  if (rows.format) return recognised(rows.format, rows.sheets, state, file.name);
  if (isSchedule(rows)) return loanImport(rows, file, state.loans);
  // Format reconnu d'office : aucune question à poser.
  const format = FORMATS.find((f) => !f.workbook && f.matches(rows));
  if (format?.pair) return pairedImport(format, rows, file, batch);
  if (format) return recognised(format, rows, state, file.name);
  const refused = refusal(rows);
  if (refused) throw new Error(refused);
  return describedImport(rows, file, state);
}
