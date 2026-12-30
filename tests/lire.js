// Lit un export inventé comme le fait l'application : un seul format doit le reconnaître.
import { FORMATS } from '../src/formats/index.js';

/** input : les lignes d'une feuille, ou un classeur [{sheet, data}]. */
export function formatFor(input) {
  const sheets = input[0]?.data ? input : [{ sheet: 'Feuille', data: input }];
  const found = FORMATS.filter((f) => f.matches(f.workbook ? sheets : sheets[0].data));
  if (found.length !== 1) throw new Error(`${found.length} formats reconnaissent ce fichier`);
  return { ...found[0], load: (...more) => found[0].read(found[0].workbook ? sheets : sheets[0].data, ...more) };
}

export const lire = (input, ...more) => formatFor(input).load(...more);
