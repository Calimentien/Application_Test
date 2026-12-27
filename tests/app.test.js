import { describe, expect, it } from 'vitest';
import { decodeText, parseCsv, parseDate, parseNumber } from '../src/parse.js';
import { extractRecords, findHeaderRow, guessMapping, headersOf } from '../src/import.js';
import { emptyState, merge } from '../src/store.js';
import { isBienPreter, readBienPreter } from '../src/bienpreter.js';
import { routeOf } from '../src/router.js';
import { analyse, totals, xirr } from '../src/perf.js';

const rows = parseCsv('Export du compte\n\nDate;Libellé;Type;Montant;Solde\n01/01/2025;Prêts;Dépôt;1 000,00 €;1 000,00\n01/01/2026;Prêts;Intérêts;"85,00";1 100,00\n');
const profile = {
  organisme: 'Org', category: 'Crowdlending', headerRow: findHeaderRow(rows),
  mapping: guessMapping(headersOf(rows, findHeaderRow(rows))), typeMap: { depot: 'versement', interets: 'ignorer' },
};

describe('lecture', () => {
  it('nombres français et anglais', () => {
    expect(['1 234,56 €', '1.234,56', '1,234.56', '(12)', '-5,5', 'abc'].map(parseNumber))
      .toEqual([1234.56, 1234.56, 1234.56, -12, -5.5, null]);
  });
  it('dates', () => {
    expect(['31/12/2025', '2025-12-31', '1/2/25', '31/02/2025', 45658].map(parseDate))
      .toEqual(['2025-12-31', '2025-12-31', '2025-02-01', null, '2025-01-01']);
  });
  it('encodage Windows', () => {
    expect(decodeText(new Uint8Array([0x44, 0xe9, 0x70]).buffer)).toBe('Dép');
  });
  it('export avec préambule', () => {
    const r = extractRecords(rows, profile);
    expect(r.values.map((v) => v.value)).toEqual([1000, 1100]);
    expect(r.flows).toMatchObject([{ kind: 'versement', amount: 1000, date: '2025-01-01' }]);
    expect(r.skipped).toBe(0);
  });
  it('signale un type d’opération inconnu', () => {
    expect(extractRecords(rows, { ...profile, typeMap: {} }).unknownTypes).toEqual(['Dépôt', 'Intérêts']);
  });
});

describe('solde courant', () => {
  const layout = { organisme: 'O', headerRow: 0, mapping: { date: 0, name: -1, type: -1, value: 2, amount: 1 }, amountKind: 'versement' };
  it('prend le dernier solde du jour, quel que soit l’ordre du fichier', () => {
    const head = ['Date', 'Montant', 'Solde'];
    const oldest = ['01/01/2025', '10', '10'];
    const a = ['02/01/2025', '5', '15'];
    const b = ['02/01/2025', '5', '20'];
    expect(extractRecords([head, oldest, a, b], layout).values[1].value).toBe(20);
    expect(extractRecords([head, b, a, oldest], layout).values[0].value).toBe(20);
  });
});

describe('fusion', () => {
  it('réimporter le même fichier ne duplique rien', () => {
    const once = merge(emptyState(), extractRecords(rows, profile), 'Crowdlending');
    const twice = merge(once.state, extractRecords(rows, profile), 'Crowdlending');
    expect(twice.added).toBe(0);
    expect(twice.state.flows).toHaveLength(1);
  });
  it('garde deux opérations identiques d’un même fichier', () => {
    const flow = { id: 'a', date: '2025-01-01', kind: 'versement', amount: 5 };
    expect(merge(emptyState(), { values: [], flows: [flow, flow] }).state.flows).toHaveLength(2);
  });
});

describe('performance', () => {
  const value = (date, v) => ({ date, value: v });
  const flow = (date, kind, amount) => ({ date, kind, amount });

  it('TRI simple', () => {
    expect(xirr([{ date: '2025-01-01', amount: -100 }, { date: '2026-01-01', amount: 110 }])).toBeCloseTo(0.1, 4);
  });
  it('un versement n’est pas une performance', () => {
    const r = analyse({}, [value('2025-01-01', 1000), value('2026-01-01', 2000)], [flow('2026-01-01', 'versement', 1000)]);
    expect(r.gain).toBe(0);
    expect(r.rate).toBeCloseTo(0, 4);
    expect(r.index.at(-1).level).toBeCloseTo(100, 6);
  });
  it('les revenus perçus comptent dans le gain', () => {
    const r = analyse({}, [value('2025-01-01', 1000), value('2026-01-01', 1000)], [flow('2025-01-01', 'versement', 1000), flow('2026-01-01', 'revenu', 50)]);
    expect(r.complete).toBe(true);
    expect(r.gain).toBe(50);
    expect(r.rate).toBeCloseTo(0.05, 3);
  });
  it('historique complet avant le premier relevé', () => {
    const r = analyse({}, [value('2026-01-01', 1100)], [flow('2025-01-01', 'versement', 1000)]);
    expect(r.gain).toBe(100);
    expect(r.index.at(-1).level).toBeCloseTo(110, 4);
  });
  it('une seule valeur sans historique : gain inconnu', () => {
    const r = analyse({}, [value('2026-01-01', 500)], []);
    expect(r.gain).toBeNull();
    expect(totals([r])).toMatchObject({ value: 500, gain: null, unmeasured: 1 });
  });
});

describe('navigation', () => {
  it('reconnaît les pages et les organismes', () => {
    expect(routeOf('')).toEqual({ page: 'accueil' });
    expect(routeOf('#/placements')).toEqual({ page: 'placements' });
    expect(routeOf(`#/organisme/${encodeURIComponent('Banque A/B')}`)).toEqual({ page: 'organisme', name: 'Banque A/B' });
    expect(routeOf('#/constructor')).toEqual({ page: 'accueil' });
    expect(routeOf('#/organisme/%')).toEqual({ page: 'accueil' });
  });
});

describe('Bienprêter', () => {
  // Chiffres inventés. Ordre du fichier : du plus récent au plus ancien.
  const file = (...lines) => [['Opération', 'N°Contrat', 'Projet', 'Entreprise', 'Date', 'Montant', 'Remarques',
    'Capital remboursé', 'Intérêts remboursés', 'Prélèvements fiscaux et sociaux', 'Montant net'], ...lines];
  const op = (type, date, amount, contract = null, capital = null, interest = null, tax = null) =>
    [type, contract, null, null, date, amount, null, capital, interest, tax, null];
  const rows = file(
    op('Retrait de fonds', '01/03/2025', -50),
    op('Prélèvements fiscaux', '01/02/2025', -3),
    op('Remboursement mensuel (new)', '01/02/2025', 110, 'C1', 100, 10, 3),
    op('Intention de prêt acceptée', '02/01/2025', -300, 'C1'),
    op('Dépôt de fonds', '01/01/2025', 500),
  );

  it('reconstitue la valeur du compte', () => {
    expect(isBienPreter(rows)).toBe(true);
    const r = readBienPreter(rows);
    expect(r.values.map((v) => v.value)).toEqual([500, 500, 507, 457]);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 500], ['retrait', 50]]);
    expect(Object.values(r.details)[0]).toMatchObject({ lent: 200, cash: 257, interest: 10, tax: 3, capital: 100, openLoans: 1 });
  });
  it('gain net et réimport sans doublon', () => {
    const data = readBienPreter(rows);
    const first = merge(emptyState(), data, 'Crowdlending');
    const again = merge(first.state, data, 'Crowdlending');
    expect([again.added, again.updated]).toEqual([0, 0]);
    const placement = Object.values(again.state.placements)[0];
    expect(analyse(placement, again.state.values, again.state.flows).gain).toBeCloseTo(7);
    expect(placement.details.interest).toBe(10);
  });
  it('refuse un export partiel ou une opération inconnue', () => {
    expect(() => readBienPreter(file(op('Retrait de fonds', '01/01/2025', -5)))).toThrow('incomplet');
    expect(() => readBienPreter(file(op('Autre chose', '01/01/2025', 5)))).toThrow('inconnu');
  });
});
