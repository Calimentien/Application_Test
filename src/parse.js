// Lecture tolérante des exports français (CSV / Excel).

export function decodeText(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function detectDelimiter(text) {
  const sample = text.split(/\r?\n/).slice(0, 20).join('\n').replace(/"[^"]*"/g, '');
  const count = (d) => sample.split(d).length - 1;
  // La virgule sert souvent de séparateur décimal : « ; » et tabulation priment.
  if (count(';') > 0) return ';';
  if (count('\t') > 0) return '\t';
  return ',';
}

export function parseCsv(text) {
  const delimiter = detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delimiter) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** « 1.234,56 », « 1,234.56 », « 1 234 » : enlève les milliers et met un point décimal. */
function withDecimalPoint(s) {
  const [comma, dot] = [s.lastIndexOf(','), s.lastIndexOf('.')];
  // Les deux présents : le dernier est la décimale. Un seul, répété : ce sont des milliers.
  if (comma >= 0 && dot >= 0) return s.replaceAll(comma > dot ? '.' : ',', '').replace(',', '.');
  if (s.indexOf(',') !== comma) return s.replaceAll(',', '');
  if (s.indexOf('.') !== dot) return s.replaceAll('.', '');
  return s.replace(',', '.');
}

/** Un montant négatif s'écrit -12, 12- ou (12). */
export function parseNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const compact = value.replace(/[\s\u00a0\u202f'€$£]|EUR/gi, '');
  const digits = compact.replace(/^\((.*)\)$/, '$1').replace(/-$/, '');
  if (!/^[+-]?[\d.,]+$/.test(digits) || !/\d/.test(digits)) return null;
  const n = Number(withDecimalPoint(digits));
  if (!Number.isFinite(n)) return null;
  return digits === compact ? n : -n;
}

function iso(y, m, d) {
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Retourne une date AAAA-MM-JJ, ou null. Les formats ambigus sont lus jour/mois. */
export function parseDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    if (value < 20000 || value > 80000) return null; // numéro de série Excel
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  if (typeof value !== 'string') return null;
  const s = value.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:$|[T\s])/);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
