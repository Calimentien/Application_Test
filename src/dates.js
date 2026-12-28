// Dates au format AAAA-MM-JJ : elles se comparent directement comme du texte.
const DAY = 86400000;

export const isoOf = (time) => new Date(time).toISOString().slice(0, 10);
export const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

const utc = (month, offset, day) => Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + offset, day);
/** month : AAAA-MM */
export const monthEnd = (month) => isoOf(utc(month, 1, 0));
export const nextMonth = (month) => (month.endsWith('12') ? `${+month.slice(0, 4) + 1}-01` : `${month.slice(0, 5)}${String(+month.slice(5) + 1).padStart(2, '0')}`);
/** La veille du premier jour du mois. */
export const beforeMonth = (month) => isoOf(utc(month, 0, 0));

/** La même date, quelques mois plus tard ; le 30 novembre + 3 mois donne le dernier jour de février. */
export function addMonths(iso, months) {
  const last = new Date(utc(iso, months + 1, 0)).getUTCDate();
  return isoOf(utc(iso, months, Math.min(+iso.slice(8), last)));
}

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
/** Tri du plus ancien au plus récent, sur « date » ou sur un autre champ. */
export const byDate = (a, b) => compare(a.date, b.date);
export const byMoment = (a, b) => compare(a.at, b.at);
