// Lecture d'un fichier déposé : quel format, et quelles questions poser.
import readExcelFile from 'read-excel-file/browser';
import { isBienPreter, readBienPreter, ORGANISME as BIENPRETER } from './bienpreter.js';
import { isPremiereBrique, readPremiereBrique, ORGANISME as BRIQUE } from './premierebrique.js';
import { askKnown, askLoan, askProfile, askSheet } from './dialogs.js';
import { extractRecords, headersOf, signatureOf } from './import.js';
import { decodeText, parseCsv } from './parse.js';
import { isSchedule, readSchedule } from './loans.js';
import { isHive5, isPeerBerry, isSwaper, isSwaperLoanList, readHive5, readPeerBerry, readSwaper } from './releve.js';

async function readRows(file) {
  const buffer = await file.arrayBuffer();
  if (/\.xlsx$/i.test(file.name)) {
    const sheets = await readExcelFile(buffer, { worker: false });
    // La Première Brique se lit sur plusieurs feuilles à la fois.
    if (isPremiereBrique(sheets)) return { workbook: sheets };
    // Un classeur de prêt a aussi des feuilles de synthèse : celle de l'échéancier se reconnaît seule.
    const schedule = sheets.find((s) => isSchedule(s.data));
    if (schedule) return schedule.data;
    const index = sheets.length > 1 ? await askSheet(file.name, sheets.map((s) => s.sheet)) : 0;
    return index === null ? null : sheets[index].data;
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Ancien format .xls : ouvrez le fichier dans Excel et enregistrez-le en .xlsx ou en CSV.');
  return parseCsv(decodeText(buffer));
}

/** Renvoie { loan }, ou { result, organisme, category, profile?, key? }, ou undefined si l'utilisateur annule. */
export async function readImport(file, state) {
  const rows = await readRows(file);
  if (!rows) return;
  if (rows.workbook) return { result: readPremiereBrique(rows.workbook), organisme: BRIQUE, category: 'Crowdfunding' };
  if (isSchedule(rows)) {
    const schedule = readSchedule(rows);
    const known = Object.keys(state.loans ?? {});
    const suggestion = known.length === 1 ? known[0] : 'Prêt immobilier';
    const answer = await askLoan(file.name, suggestion, state.loans?.[suggestion]?.organisme);
    return answer && { loan: { ...answer, schedule } };
  }
  // Format reconnu d'office : aucune question à poser.
  if (isBienPreter(rows)) return { result: readBienPreter(rows), organisme: BIENPRETER, category: 'Crowdlending' };
  // Relevés d'opérations : on complète ce qui a déjà été importé.
  const statement = [[isSwaper, readSwaper, 'Swaper'], [isPeerBerry, readPeerBerry, 'PeerBerry'],
    [isHive5, readHive5, 'Hive5']].find(([is]) => is(rows));
  if (statement) {
    const [, read, organisme] = statement;
    const known = state.placements[`${organisme}|${organisme}`]?.details?.operations;
    return { result: read(rows, known), organisme, category: 'Crowdlending' };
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
