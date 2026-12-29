// Forme attendue des données. Une sauvegarde restaurée ou un envoi au serveur ne sont pas fiables : tout est vérifié.
import { MAX_MONTHS } from './alerts.js';
import { siteUrl } from './links.js';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string';
const isNumber = Number.isFinite;
const isDate = (v) => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isMonth = (v) => isText(v) && /^\d{4}-\d{2}$/.test(v);

// Assemblages : chacun renvoie un test.
const optional = (test) => (v) => v === undefined || test(v);
const oneOf = (...allowed) => (v) => allowed.includes(v);
const listOf = (test) => (v) => Array.isArray(v) && v.every(test);
const mapOf = (test) => (v) => isObject(v) && !Object.hasOwn(v, '__proto__') && Object.values(v).every(test);
const shape = (fields) => (v) => isObject(v) && Object.entries(fields).every(([key, test]) => test(v[key]));
/** Un objet dont tous les champs sont des nombres, sauf ceux nommés ici. */
const numbersExcept = (named) => (v) => isObject(v)
  && Object.entries(v).every(([key, value]) => (Object.hasOwn(named, key) ? named[key] : isNumber)(value));

// Détail d'un compte de prêts : des nombres, des mois et, pour les relevés, les opérations [date, code, prêt, montant].
const isOperation = (o) => Array.isArray(o) && isDate(o[0]) && isText(o[1]) && isText(o[2]) && isNumber(o[3]);
const isDetails = numbersExcept({
  date: (v) => v === '' || isDate(v), months: listOf(numbersExcept({ month: isMonth })), operations: listOf(isOperation),
});
const isPlacement = shape({
  organisme: isText, banque: optional(isText), name: isText, libelle: optional(isText), category: optional(isText), taxes: optional(oneOf('', 'brut', 'net')), details: optional(isDetails),
});

// Prêt : des échéances [date, mensualité, capital, intérêts, assurance, restant dû].
const isDueDate = (r) => Array.isArray(r) && r.length === 6 && isDate(r[0]) && r.slice(1).every((x) => isNumber(x));
const isLoan = shape({ name: isText, libelle: optional(isText), organisme: optional(isText), schedule: (v) => listOf(isDueDate)(v) && v.length > 0 });

// Description d'un format de fichier donnée par l'utilisateur. Seul l'organisme est exigé, pour accepter les plus anciennes.
const isProfile = shape({
  organisme: isText, category: optional(isText), fixedName: optional(isText), signature: optional(isText), amountKind: optional(isText),
  headerRow: optional((v) => Number.isInteger(v) && v >= 0), mapping: optional(mapOf(Number.isInteger)), typeMap: optional(mapOf(isText)),
});

export const isValidState = shape({
  version: oneOf(1),
  placements: mapOf(isPlacement),
  values: listOf(shape({ id: isText, date: isDate, value: isNumber })),
  flows: listOf(shape({ id: isText, date: isDate, kind: oneOf('versement', 'retrait', 'revenu'), amount: isNumber })),
  profiles: mapOf(isProfile),
  loans: optional(mapOf(isLoan)),
  // Délais des notifications, par type de placement : des mois entiers, de 1 à 18.
  delays: optional(mapOf((m) => Number.isInteger(m) && m >= 1 && m <= MAX_MONTHS)),
  // Site Internet de chaque organisme.
  links: optional(mapOf((url) => isText(url) && siteUrl(url) === url)),
  imports: optional(listOf(shape({ file: isText, at: isText, organisme: optional(isText) }))),
});
