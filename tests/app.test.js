import { refusal } from '../src/formats/index.js';
import { describe, expect, it } from 'vitest';
import { decodeText, parseCsv, parseDate, parseNumber } from '../src/parse.js';
import { extractRecords, findHeaderRow, guessMapping, headersOf } from '../src/import.js';
import { isValidState } from '../src/validate.js';
import { emptyState, extract, merge, recordImport, removeLoan, renameItem, restorePart, setLoan, setSite, updatePlacement } from '../src/store.js';
import { siteIcon, siteUrl } from '../src/links.js';
import { byYear, insuranceIncluded, isSchedule, loanCurves, loanRate, loanSummary, readSchedule } from '../src/loans.js';
import { isBienPreter, readBienPreter } from '../src/formats/bienpreter.js';
import { isPremiereBrique, readPremiereBrique } from '../src/formats/premierebrique.js';
import { basisOf } from '../src/taxes.js';
import { analyseAll } from '../src/perf.js';
import { isHive5, isPeerBerry, isSwaper, readHive5, readPeerBerry, readSwaper } from '../src/formats/releve.js';
import { isLivret, readLivret } from '../src/formats/livret.js';
import { isAfranga, readAfranga } from '../src/formats/afranga.js';
import { isBondora, readBondora } from '../src/formats/bondora.js';
import { isDebitum, readDebitum } from '../src/formats/debitum.js';
import { isLendermarket, readLendermarket } from '../src/formats/lendermarket.js';
import { isLoanch, readLoanch } from '../src/formats/loanch.js';
import { isMaclear, readMaclear } from '../src/formats/maclear.js';
import { isMintos, readMintos } from '../src/formats/mintos.js';
import { isModena, readModena } from '../src/formats/modena.js';
import { isMonefit, readMonefit } from '../src/formats/monefit.js';
import { isTradeRepublic, readTradeRepublic } from '../src/formats/traderepublic.js';
import { isTwino, readTwino } from '../src/formats/twino.js';
import { isNectaro, readNectaro } from '../src/formats/nectaro.js';
import { readPerOperations, readPerPositions } from '../src/formats/per.js';
import { byBank, holderOf, knownBanks, nameOf, organismeCounts } from '../src/banks.js';
import { nameTaken } from '../src/rename.js';
import { OTHERS, slices } from '../src/donut.js';
import { bell, bulb, isStale, lastDataOf, staleData } from '../src/alerts.js';
import { formatVersion } from '../version.js';
import { routeOf } from '../src/router.js';
import { toCsv } from '../src/export.js';
import { averageReturn, monthlyReturns, periodGain, periodReturn } from '../src/months.js';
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
  it('ne modifie jamais l’état de départ, et partage ce qui n’a pas changé', () => {
    const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
    const base = freeze(setLoan(merge(emptyState(), extractRecords(rows, profile), 'Autre').state, 'Prêt', [['2025-01-05', 1, 1, 0, 0, 9]]));
    const id = Object.keys(base.placements)[0];
    const [value] = base.values;
    const { state, updated } = merge(base, { values: [{ ...value, value: 5 }], flows: [], details: { [id]: { date: '2026-01-01', rewrites: 1 } } }, 'Autre');
    expect([updated, state.values.length, base.values.length]).toEqual([1, 1, 2]);
    expect(state.loans).toBe(base.loans);
    const logged = recordImport(updatePlacement(removeLoan(base, 'Prêt'), id, { taxes: 'net' }), ['a.csv'], 'Org', { key: 'k', profile });
    expect([base.imports, base.profiles, base.placements[id].taxes]).toEqual([[], {}, undefined]);
    expect([logged.imports[0].file, logged.profiles.k, logged.placements[id].taxes]).toEqual(['a.csv', profile, 'net']);
    expect(logged.values).toBe(base.values);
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

describe('prêts par banque', () => {
  it('regroupe les prêts, ceux sans banque en dernier', () => {
    const loans = [{ name: 'c' }, { name: 'a', organisme: 'Zeta' }, { name: 'b', organisme: 'Alpha' }, { name: 'd', organisme: 'Zeta' }];
    expect(byBank(loans).map(([bank, own]) => [bank, own.map((l) => l.name)]))
      .toEqual([['Alpha', ['b']], ['Zeta', ['a', 'd']], ['Banque non précisée', ['c']]]);
  });
});

describe('placements par organisme', () => {
  it('compte les placements de chaque organisme', () => {
    const placements = { a: { organisme: 'Zeta' }, b: { organisme: 'Alpha' }, c: { organisme: 'Zeta' } };
    expect(organismeCounts(placements)).toEqual([['Alpha', 1, 'Alpha'], ['Zeta', 2, 'Zeta']]);
  });
});

describe('notifications', () => {
  const state = (date) => ({ placements: { a: { organisme: 'Exemple' } }, values: [{ id: 'a', date, value: 1 }], flows: [] });
  it('signale une dernière donnée de plus de trois mois, pas avant', () => {
    expect(staleData(state('2026-12-23'), '2027-03-23')).toEqual([]);
    expect(staleData(state('2026-12-23'), '2027-03-24')).toEqual([{ organisme: 'Exemple', title: 'Exemple', type: 'Autre', date: '2026-12-23', months: 3 }]);
  });
  it('compte en mois même en fin de mois', () => {
    expect(staleData(state('2026-11-30'), '2027-02-28')).toEqual([]);
    expect(staleData(state('2026-11-30'), '2027-03-01')).toHaveLength(1);
  });
  it('applique le délai réglé pour chaque type de placement', () => {
    const two = { placements: { a: { organisme: 'Banque', category: 'Livrets' }, b: { organisme: 'Banque', category: 'Crypto' } },
      values: [{ id: 'a', date: '2026-01-01', value: 1 }, { id: 'b', date: '2026-01-01', value: 1 }], flows: [], delays: { Livrets: 12 } };
    expect(staleData(two, '2026-06-01').map((a) => a.type)).toEqual(['Crypto']);
    expect(staleData(two, '2027-01-02').map((a) => a.type).sort()).toEqual(['Crypto', 'Livrets']);
  });
  it('refuse un délai hors de 1 à 18 mois entiers', () => {
    for (const months of [1, 18]) expect(isValidState({ ...emptyState(), delays: { Livrets: months } })).toBe(true);
    for (const months of [0, 19, 1.5, -3, '3']) expect(isValidState({ ...emptyState(), delays: { Livrets: months } })).toBe(false);
  });
  it('allume une ampoule rouge seulement pour le type en retard', () => {
    const alerts = [{ organisme: 'Banque', type: 'Crypto' }];
    expect(isStale(alerts, { organisme: 'Banque', category: 'Crypto' })).toBe(true);
    expect(isStale(alerts, { organisme: 'Banque', category: 'Livrets' })).toBe(false);
    expect(bulb(true)).toContain('Données à mettre à jour');
    expect(bulb(false)).toContain('Données à jour');
  });
  it('affiche leur nombre sur la cloche', () => {
    expect(bell([{ organisme: 'A & B', type: 'Autre', date: '2026-01-02', months: 3 }])).toContain('Notifications : 1');
    expect(bell([])).toContain('Aucune notification.');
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

describe('Swaper', () => {
  // Chiffres inventés.
  const file = (...lines) => [['Booking date', 'Transaction type', 'Amount', 'Processing time', 'Loan id', 'Loan number', 'Loan originator'], ...lines];
  const op = (date, type, amount, loan = null) => [date, type, amount, null, null, loan, null];
  const first = file(
    op('2025-01-01', 'FUNDING', 500),
    op('2025-01-02', 'INVESTMENT', -300, 'L1'),
    op('2025-02-01', 'REPAYMENT_PRINCIPAL', 100, 'L1'),
    op('2025-02-01', 'REPAYMENT_INTEREST', 4, 'L1'),
  );
  const next = file(
    op('2025-02-01', 'REPAYMENT_PRINCIPAL', 100, 'L1'),
    op('2025-03-01', 'BUYBACK_PRINCIPAL', 200, 'L1'),
    op('2025-03-01', 'BUYBACK_INTEREST', 2, 'L1'),
    op('2025-03-02', 'WITHDRAWAL', -50),
  );
  const detailsOf = (result) => Object.values(result.details)[0];

  it('reconstitue la valeur du compte', () => {
    expect(isSwaper(first)).toBe(true);
    const r = readSwaper(first);
    expect(r.values.map((v) => v.value)).toEqual([500, 500, 504]);
    expect(detailsOf(r)).toMatchObject({ lent: 200, cash: 304, interest: 4, capital: 100, openLoans: 1, closedLoans: 0 });
  });
  it('complète avec la période suivante, sans compter deux fois le jour commun', () => {
    const start = readSwaper(first);
    const r = readSwaper(next, detailsOf(start).operations);
    expect(detailsOf(r)).toMatchObject({ lent: 0, cash: 456, interest: 6, capital: 300, closedLoans: 1 });
    const merged = merge(merge(emptyState(), start, 'Crowdlending').state, r, 'Crowdlending').state;
    expect(merged.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 500], ['retrait', 50]]);
    expect(merged.values.at(-1).value).toBe(456);
  });
  it('ignore la répétition du fichier entier', () => {
    const [header, ...lines] = first;
    expect(detailsOf(readSwaper([header, ...lines, ...lines])).cash).toBe(304);
  });
  it('refuse un historique troué', () => {
    expect(() => readSwaper(next)).toThrow('incomplet');
    const gap = file(op('2025-04-01', 'REPAYMENT_INTEREST', 1, 'L1'));
    expect(() => readSwaper(gap, detailsOf(readSwaper(first)).operations)).toThrow('période');
    expect(() => readSwaper(file(op('2025-01-01', 'AUTRE', 1)))).toThrow('inconnu');
  });
});

describe('dernière donnée connue', () => {
  it('prend la date la plus récente, valeur ou opération, de l’organisme seul', () => {
    const state = {
      placements: { a: { organisme: 'A' }, b: { organisme: 'B' } },
      values: [{ id: 'a', date: '2025-03-01' }, { id: 'b', date: '2025-09-01' }],
      flows: [{ id: 'a', date: '2025-04-01' }],
    };
    expect([lastDataOf(state, 'A'), lastDataOf(state, 'C')]).toEqual(['2025-04-01', '']);
  });
});

describe('numéro de version', () => {
  it('Année.Mois.Jour_Heure, à l’heure de Paris', () => {
    expect(formatVersion(new Date('2026-01-05T23:07:00Z'))).toBe('2026.01.06_00h07');
  });
});

describe('rendement mensuel', () => {
  const placement = (dates, amounts) => analyse({ id: 'x', complete: false },
    dates.map((date, i) => ({ id: 'x', date, value: amounts[i] })), []);

  it('un mois par mois, le premier et le dernier signalés s’ils sont incomplets', () => {
    const months = monthlyReturns([placement(['2025-01-15', '2025-01-31', '2025-02-28', '2025-03-10'], [1000, 1005, 1015.05, 1016])]);
    expect(months.map((m) => [m.month, m.partial])).toEqual([['2025-01', true], ['2025-02', false], ['2025-03', true]]);
    expect(months[1].rate).toBeCloseTo(0.01, 6);
    expect(averageReturn(months)).toBeCloseTo(0.01, 6);
  });
  it('répartit un gain entre deux relevés éloignés et pondère par la valeur', () => {
    const slow = placement(['2024-12-31', '2025-02-28'], [3000, 3000 * 1.02]);
    const flat = placement(['2024-12-31', '2025-02-28'], [1000, 1000]);
    const [january, february] = monthlyReturns([slow, flat]).filter((m) => m.month > '2024-12');
    expect(january.rate).toBeGreaterThan(0.007);
    expect(january.rate).toBeLessThan(0.008);
    expect(february.rate).toBeLessThan(january.rate);
  });
});

describe('rendement sur une période', () => {
  it('cumule les derniers mois complets, et exige qu’il y en ait assez', () => {
    const months = [...Array(7)].map((_, i) => ({ rate: i ? 0.01 : 0.5, partial: false })).concat({ rate: 0.9, partial: true });
    expect(periodReturn(months, 6)).toBeCloseTo(1.01 ** 6 - 1, 10);
    expect(periodReturn(months.slice(0, 5), 6)).toBeNull();
  });
});

describe('gain sur une période', () => {
  const dates = [...Array(15)].map((_, i) => new Date(Date.UTC(2025, i, 0)).toISOString().slice(0, 10));
  const flows = [{ id: 'x', date: dates[0], kind: 'versement', amount: 1000 }, { id: 'x', date: dates[10], kind: 'versement', amount: 500 }];
  const values = dates.map((date, i) => ({ id: 'x', date, value: 1000 + 10 * i + (i >= 10 ? 500 : 0) }));

  it('compte les gains des douze derniers mois complets, sans les versements', () => {
    const r = analyse({ id: 'x' }, values, flows);
    expect(r.gain).toBe(140);
    expect(periodGain([r], 12)).toBeCloseTo(120, 8);
    expect(periodGain([analyse({ id: 'x' }, values.slice(0, 6), flows.slice(0, 1))], 12)).toBeNull();
  });
});

describe('prêt', () => {
  it('a sa propre adresse', () => {
    expect(routeOf('#/prets/Maison%20neuve')).toEqual({ page: 'prets', name: 'Maison neuve' });
    expect(routeOf('#/banque/Ma%20Banque')).toEqual({ page: 'banque', name: 'Ma Banque' });
    expect(routeOf('#/banque')).toEqual({ page: 'accueil' });
    expect(routeOf(`#/placement/${encodeURIComponent('Banque|Livret A')}`)).toEqual({ page: 'placement', name: 'Banque|Livret A' });
  });
  const rows = [['Mon prêt'], ['Échéance', 'N°', 'Mensualité', 'Capital', 'Intérêts', 'Assurance', 'Capital restant dû'],
    ['05/11/2025', 1, 1015, 1000, 10, 5, 2000], ['05/12/2025', 2, 1012, 1000, 7, 5, 1000], ['05/01/2026', 3, 1008, 1000, 3, 5, 0],
    ['Total', null, 3035, 3000, 20, 15, null]];
  const loan = { name: 'Prêt', schedule: readSchedule(rows) };
  it('lit l’échéancier, sans la ligne de total', () => {
    expect(isSchedule(rows)).toBe(true);
    expect(isSchedule([['Date', 'Montant', 'Solde']])).toBe(false);
    expect(loan.schedule).toHaveLength(3);
    expect(loan.schedule[0]).toEqual(['2025-11-05', 1015, 1000, 10, 5, 2000]);
  });
  it('situe le prêt à une date', () => {
    expect(loanSummary(loan, '2025-12-05')).toMatchObject({
      borrowed: 3000, remaining: 1000, repaid: 2000, interestPaid: 17, interestDue: 3, insuranceDue: 5, paidCount: 2, end: '2026-01-05',
    });
    expect(loanSummary(loan, '2025-01-01')).toMatchObject({ remaining: 3000, paidCount: 0 });
    expect(loanSummary(loan, '2027-01-01')).toMatchObject({ remaining: 0, next: null });
    expect(byYear(loan).map((y) => [y.year, y.count, y.capital, y.remaining])).toEqual([['2025', 2, 2000, 1000], ['2026', 1, 1000, 0]]);
  });
  it('cumule les intérêts et l’assurance, avec le capital de chaque mois', () => {
    expect(loanCurves(loan).map((c) => [c.remaining, c.capital, c.interest, c.insurance, c.cost]))
      .toEqual([[2000, 1000, 10, 5, 15], [1000, 1000, 17, 10, 27], [0, 1000, 20, 15, 35]]);
  });
  it('garde l’organisme prêteur quand l’échéancier est réimporté', () => {
    const once = setLoan(emptyState(), 'Prêt', loan.schedule, 'Banque X');
    expect(setLoan(once, 'Prêt', loan.schedule).loans['Prêt'].organisme).toBe('Banque X');
    expect(setLoan(once, 'Prêt', loan.schedule, '').loans['Prêt'].organisme).toBeUndefined();
    expect(isValidState(once)).toBe(true);
    expect(isValidState({ ...once, loans: { x: { name: 'x', organisme: 1, schedule: loan.schedule } } })).toBe(false);
  });
  it('reconnaît une assurance comprise ou non dans la mensualité', () => {
    expect(insuranceIncluded(['2025-01-05', 1015, 1000, 10, 5, 0])).toBe(true);
    expect(insuranceIncluded(['2025-01-05', 1010, 1000, 10, 5, 0])).toBe(false);
  });
  it('déduit le taux annuel des intérêts', () => {
    expect(loanRate(loan)).toBeCloseTo(0.04, 6); // médiane de 4 %, 4,2 % et 3,6 %
  });
  it('remplace un prêt de même nom, sans toucher aux placements', () => {
    const once = setLoan(emptyState(), 'Prêt', loan.schedule);
    const twice = setLoan(once, 'Prêt', loan.schedule.slice(0, 2));
    expect(twice.loans['Prêt'].schedule).toHaveLength(2);
    expect(twice.placements).toEqual({});
    expect(removeLoan(twice, 'Prêt').loans).toEqual({});
  });
});

describe('PeerBerry', () => {
  // Chiffres inventés, du plus récent au plus ancien comme dans l'export.
  const file = [['ID', 'Date', 'Type', 'Amount', 'Currency', 'Loan ID', 'Country', 'Loan Status'],
    [5, '2025-03-01', 'BUYBACK_INTEREST', '2.00', 'EUR', 11, 'X', 'FINISHED'],
    [4, '2025-03-01', 'BUYBACK_PRINCIPAL', '300.00', 'EUR', 11, 'X', 'FINISHED'],
    [3, '2025-02-01', 'INVESTMENT', '-300.00', 'EUR', 11, 'X', 'FINISHED'],
    [2, '2025-01-02', 'WITHDRAWAL', '-100.00', 'EUR', 0, null, null],
    [1, '2025-01-01', 'DEPOSIT', '1000.00', 'EUR', 0, null, null]];
  it('reconstitue la valeur du compte', () => {
    expect([isPeerBerry(file), isSwaper(file)]).toEqual([true, false]);
    const r = readPeerBerry(file);
    expect(r.values.map((v) => [v.organisme, v.value])).toEqual([['PeerBerry', 1000], ['PeerBerry', 900], ['PeerBerry', 900], ['PeerBerry', 902]]);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 100]]);
    expect(r.details['PeerBerry|PeerBerry']).toMatchObject({ lent: 0, cash: 902, interest: 2, capital: 300, closedLoans: 1 });
  });
  it('refuse une autre devise ou une opération inconnue', () => {
    const bad = (i, value) => [file[0], file[5].map((c, j) => (j === i ? value : c))];
    expect(() => readPeerBerry(bad(4, 'PLN'))).toThrow('devise');
    expect(() => readPeerBerry(bad(2, 'AUTRE'))).toThrow('PeerBerry inconnu');
  });
});

describe('Hive5', () => {
  // Chiffres inventés ; montants tous positifs et lignes dans le désordre, comme dans l'export.
  const header = ['Date', 'ID', 'Payment type', 'Investment ID', 'Amount', 'Currency'];
  const row = (date, id, type, loan, amount) => [new Date(`${date}T01:00:00Z`), id, type, loan, amount, 'EUR'];
  const file = [header,
    row('2025-03-01', 6, 'Repayment', 11, 303), row('2025-02-01', 3, 'Repayment', 11, 3),
    row('2025-01-01', 2, 'Investment', 11, 300), row('2025-01-01', 1, 'Deposit', '---', 1000),
    row('2025-02-01', 4, 'Investment', 12, 200), row('2025-03-01', 5, 'Repayment', 12, 100),
    row('2025-03-01', 7, 'Repayment', '---', 0.5), row('2025-04-01', 8, 'Withdrawal', '---', 400)];
  it('sépare le capital des intérêts', () => {
    expect([isHive5(file), isPeerBerry(file), isSwaper(file)]).toEqual([true, false, false]);
    const r = readHive5(file);
    expect(r.details['Hive5|Hive5']).toMatchObject({ lent: 100, capital: 400, interest: 6.5, openLoans: 1, closedLoans: 1, cash: 506.5 });
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 400]]);
    expect(r.values.at(-1).value).toBe(606.5);
  });
  it('refuse un remboursement dont le placement manque', () => {
    expect(() => readHive5([...file, row('2025-03-01', 9, 'Repayment', 99, 5)])).toThrow('incomplet');
  });
});

describe('La Première Brique', () => {
  // Projets et chiffres inventés, avec la note qui précède les titres comme dans l'export.
  const sheets = [
    { sheet: 'Mes prêts', data: [['Note'], ['Date de collecte (JJ/MM/AAAA)', 'Nom du projet', 'Statut', 'Montant investi (€)', 'Date de signature (JJ/MM/AAAA)'],
      ['01/01/2025', 'Projet A', 'Remboursée', 1000, '02/01/2025'], ['01/02/2025', 'Projet B', 'Finalisée', 500, null]] },
    { sheet: 'Mes revenus', data: [['Projet', 'Statut', 'Montant à payer (€)', 'Part du capital (€)', 'Date de paiement (JJ/MM/AAAA)'],
      ['Projet A', 'Payée', 1100, 1000, '01/06/2025'], ['Projet B', 'Payée', 5, 0, '01/06/2025'], ['Projet B', 'Programmée', 0, 0, null]] },
  ];
  it('suit l’argent placé et ce que les projets rendent', () => {
    expect(isPremiereBrique(sheets)).toBe(true);
    expect(isPremiereBrique([sheets[1]])).toBe(false);
    const r = readPremiereBrique(sheets);
    expect(r.values.map((v) => [v.date, v.value])).toEqual([['2025-01-02', 1000], ['2025-02-01', 1500], ['2025-06-01', 500]]);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['versement', 500], ['retrait', 1000], ['revenu', 100], ['revenu', 5]]);
    const [p] = analyseAll(merge(emptyState(), r, 'Crowdfunding').state);
    expect([p.gain, p.invested]).toEqual([105, 500]);
    expect(merge(merge(emptyState(), r).state, r).added).toBe(0);
  });
});

describe('sauvegarde d’un seul placement ou prêt', () => {
  const data = (id, value) => ({ values: [{ id, organisme: id, name: id, date: '2025-01-01', value }], flows: [] });
  const state = setLoan(merge(merge(emptyState(), data('A', 10), 'Autre').state, data('B', 20), 'Autre').state, 'Maison', [['2025-01-05', 1, 1, 0, 0, 9]]);
  it('n’emporte que l’élément choisi', () => {
    const a = extract(state, { organisme: 'A' });
    expect([Object.keys(a.placements), a.values.length, a.loans, a.partial]).toEqual([['A'], 1, undefined, true]);
    expect(Object.keys(extract(state, { loan: 'Maison' }).loans)).toEqual(['Maison']);
    expect(isValidState(a)).toBe(true);
  });
  it('se restaure sans toucher au reste', () => {
    const changed = merge(state, data('A', 99), 'Autre').state;
    const back = restorePart(changed, extract(state, { organisme: 'A' }));
    expect(back.values.map((v) => [v.id, v.value]).sort()).toEqual([['A', 10], ['B', 20]]);
    expect(back.loans).toEqual(state.loans);
    expect(restorePart(emptyState(), extract(state, { loan: 'Maison' })).loans).toEqual(state.loans);
  });
});

describe('extraction CSV', () => {
  it('opérations et valeurs d’un placement, sans formule exécutable', () => {
    const state = merge(emptyState(), {
      values: [{ id: 'a', organisme: '=Banque;X', name: 'Compte', date: '2025-02-01', value: 1200.5 }],
      flows: [{ id: 'a', organisme: '=Banque;X', name: 'Compte', date: '2025-01-01', kind: 'versement', amount: 1000 }],
    }, 'Autre').state;
    const lines = toCsv(extract(state, { organisme: '=Banque;X' })).split('\r\n');
    expect(lines[1]).toBe('01/01/2025;"\'=Banque;X";Compte;Versement;1000,00');
    expect(lines[2]).toBe('01/02/2025;"\'=Banque;X";Compte;Valeur;1200,50');
  });
  it('l’échéancier d’un prêt se réimporte à l’identique', () => {
    const schedule = [['2025-01-05', 1015, 1000, 10, 5, 2000], ['2025-02-05', 1012, 1000, 7, 5, 1000]];
    const text = toCsv(extract(setLoan(emptyState(), 'Prêt', schedule), { loan: 'Prêt' }));
    expect(readSchedule(parseCsv(text.slice(1)))).toEqual(schedule);
  });
});

describe('rendement brut ou net', () => {
  const of = (organisme, taxes) => ({ placement: { organisme, taxes } });
  it('dépend de l’organisme, ou de ce que l’utilisateur précise', () => {
    expect(basisOf([of('Bienprêter', 'brut')])).toBe('net');
    expect(basisOf([of('Ma banque', 'net'), of('Bienprêter')])).toBe('net');
    expect(basisOf([of('Swaper'), of('Bienprêter')])).toBe('brut + net');
    expect(basisOf([of('Swaper'), of('Ma banque')])).toBe('brut/net ?');
    expect(isValidState({ ...emptyState(), placements: { a: { id: 'a', organisme: 'o', name: 'n', taxes: 'autre' } } })).toBe(false);
  });
});

describe('Livret BoursoBank', () => {
  const header = ['Date Opération', 'Date Valeur', 'Libellé', 'Solde', 'Numéro Compte', 'Libellé Compte', 'Solde'];
  const line = (booked, value, label, amount, balance) => [booked, value, label, amount, '000', 'Livret A (test)', balance];
  const opened = ['2024-01-02', '2024-01-02', 'VIR Virement interne', '1 000,00', '000', 'Livret A (test)', 1000];
  // Le solde de la ligne d'intérêts ne les compte pas encore : sa date de valeur précède son enregistrement.
  const interest = line('2025-01-02', '2024-12-31', '*INTER.BRUTS 31/12/24', '30,00', 1000);
  const out = line('2025-03-01', '2025-03-01', 'VIR Virement depuis LIVRET A', '-30,00', 1000);
  const file = [header, out, interest, opened];

  it('reconstitue le solde, et sépare les intérêts des versements', () => {
    expect(isLivret(file)).toBe(true);
    const r = readLivret(file);
    expect(r.values.map((v) => [v.name, v.date, v.value])).toEqual([
      ['Livret A (test)', '2024-01-02', 1000], ['Livret A (test)', '2024-12-31', 1030], ['Livret A (test)', '2025-03-01', 1000]]);
    // Une opération en cours d'année ne reste pas un relevé après l'import suivant.
    const later = [header, line('2025-04-01', '2025-04-01', 'VIR', '5,00', 1000), ...file.slice(1)];
    const state = merge(merge(emptyState(), r, 'Livrets').state, readLivret(later), 'Livrets').state;
    expect(state.values.map((v) => v.date)).toEqual(['2024-01-02', '2024-12-31', '2025-04-01']);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 30]]);
    expect(r.details['BoursoBank|Livret A (test)']).toMatchObject({ interest: 30 });
    expect(isValidState(merge(emptyState(), r, 'Livrets').state)).toBe(true);
  });

  it('complète par périodes, mais refuse un premier import tronqué', () => {
    const known = readLivret([header, interest, opened]).details['BoursoBank|Livret A (test)'].operations;
    expect(() => readLivret([header, out, interest])).toThrow('incomplet');
    expect(readLivret([header, out, interest], known).values.at(-1).value).toBe(1000);
  });
});

describe('PER BoursoBank', () => {
  const op = (date, nature, amount, status = 'Validé') => [date, nature, 'C1', status, amount];
  const operations = [['Date', 'Nature', 'Compartiment', 'Statut', 'Montant'],
    op('2025-01-10', 'Versement initial', '1 000,00 €'), op('2025-02-01', 'Frais de gestion', '-2,00 €'),
    op('2025-03-01', 'Arbitrage en sortie', '-50,00 €'), op('2025-04-01', 'Versement', '500,00 €', 'En cours'), op('2025-05-01', 'Frais de gestion', null)];
  const positions = [['valeur', 'quantité', 'Prix revient', 'Cours', '+/- latentes', '+/- %', 'Montant'],
    ['Fonds A', '1', '1', '1', '0', '0%', '600.10'], ['Fonds B', '1', '1', '1', '0', '0%', '450.20']];

  it('ne compte que les versements validés, et prend la valeur à la date du nom de fichier', () => {
    const flows = readPerOperations(operations);
    expect(flows.flows.map((f) => [f.name, f.date, f.kind, f.amount])).toEqual([['PER', '2025-01-10', 'versement', 1000]]);
    const value = readPerPositions(positions, undefined, 'export-positions-per-15-06-2025_10-00-00.csv');
    expect(value.values.map((v) => [v.date, v.value])).toEqual([['2025-06-15', 1050.3]]);
    const state = merge(merge(emptyState(), flows, 'Autre').state, value, 'Autre').state;
    expect(analyseAll(state)[0]).toMatchObject({ invested: 1000, complete: true });
    expect(() => readPerPositions(positions, undefined, 'positions.csv')).toThrow('date');
    expect(readPerPositions(positions, undefined, 'positions.csv', '2025-06-20').values[0].date).toBe('2025-06-20');
    expect(() => readPerOperations([operations[0], op('2025-01-01', 'Rachat', '-1 €')])).toThrow('inconnu');
  });
});

describe('répartition en anneau', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ name: `O${i + 1}`, value: n - i }));

  it('additionne par nom, de la plus grosse part à la plus petite, sans les montants nuls', () => {
    const list = slices([{ name: 'A', value: 1 }, { name: 'B', value: 5 }, { name: 'A', value: 2 }, { name: 'C', value: 0 }], 'name', 'value');
    expect(list.map((s) => [s.name, s.amount])).toEqual([['B', 5], ['A', 3]]);
  });

  it('au-delà de huit parts, les plus petites forment « Autres »', () => {
    expect(slices(rows(8), 'name', 'value')).toHaveLength(8);
    const list = slices(rows(10), 'name', 'value');
    expect(list).toHaveLength(8);
    expect(list.at(-1)).toMatchObject({ name: OTHERS, others: true, amount: 6 });
    expect(list.at(-1).rows.map((r) => r.name)).toEqual(['O8', 'O9', 'O10']);
  });
});

describe('banque d’un placement', () => {
  const record = (organisme, name, value) => ({ id: `${organisme}|${name}`, organisme, name, date: '2026-01-01', value });
  const data = { values: [record('BoursoBank', 'Livret A', 100), record('BoursoBank', 'PER', 200)], flows: [] };
  const state = merge(emptyState(), data, 'Livrets').state;
  const moved = updatePlacement(state, 'BoursoBank|PER', { banque: 'BNP Paribas' });

  it('le placement est rangé sous sa banque, sans changer d’identité', () => {
    expect(organismeCounts(moved.placements)).toEqual([['BNP Paribas', 1, 'BNP Paribas'], ['BoursoBank', 1, 'BoursoBank']]);
    expect(holderOf(moved.placements['BoursoBank|PER'])).toBe('BNP Paribas');
    expect(isValidState(moved)).toBe(true);
    expect(isValidState(updatePlacement(state, 'BoursoBank|PER', { banque: 3 }))).toBe(false);
  });

  it('un nouvel import du même fichier garde la banque choisie', () => {
    const next = merge(moved, data, 'Livrets').state;
    expect(next.placements['BoursoBank|PER'].banque).toBe('BNP Paribas');
    expect(next.values).toHaveLength(2);
  });

  it('les banques des prêts et des placements sont proposées ensemble', () => {
    expect(knownBanks(setLoan(moved, 'Maison', [['2026-01-05', 1, 1, 0, 0, 0]], 'Crédit Modèle'))).toEqual(['BNP Paribas', 'BoursoBank', 'Crédit Modèle']);
  });

  it('la sauvegarde d’une banque se restaure sans doublon, même après un nouveau changement', () => {
    const part = extract(moved, { organisme: 'BNP Paribas' });
    expect(Object.keys(part.placements)).toEqual(['BoursoBank|PER']);
    for (const current of [moved, state]) {
      const back = restorePart(current, part);
      expect(back.values.map((v) => v.id).sort()).toEqual(['BoursoBank|Livret A', 'BoursoBank|PER']);
      expect(back.placements['BoursoBank|PER'].banque).toBe('BNP Paribas');
    }
  });
});

describe('renommage', () => {
  const data = { values: [{ id: 'B|Livret A', organisme: 'B', name: 'Livret A', date: '2026-01-01', value: 100 }, { id: 'B|PER', organisme: 'B', name: 'PER', date: '2026-01-01', value: 200 }], flows: [] };
  const schedule = [['2026-01-05', 1, 1, 0, 0, 0]];
  const state = setLoan(setLoan(merge(emptyState(), data, 'Livrets').state, 'credit', schedule, 'Banque'), 'auto', schedule);
  const renamed = renameItem(renameItem(state, 'placement', 'B|Livret A', 'Précaution'), 'prets', 'credit', 'Maison');

  it('change le nom affiché, pas l’identité ni la règle brut ou net', () => {
    const placement = renamed.placements['B|Livret A'];
    expect([nameOf(placement), placement.name]).toEqual(['Précaution', 'Livret A']);
    expect(isValidState(renamed)).toBe(true);
    expect(isValidState(renameItem(state, 'prets', 'auto', 5))).toBe(false);
    expect(renameItem(renamed, 'placement', 'B|Livret A', '').placements['B|Livret A']).not.toHaveProperty('libelle');
  });

  it('un nouvel import garde le nom choisi, sans doublon', () => {
    const next = merge(renamed, data, 'Livrets').state;
    expect(Object.keys(next.placements)).toHaveLength(2);
    expect(nameOf(next.placements['B|Livret A'])).toBe('Précaution');
    for (const typed of ['credit', 'Maison']) {
      const loans = setLoan(renamed, typed, schedule).loans;
      expect(Object.keys(loans)).toEqual(['credit', 'auto']);
      expect(loans.credit).toMatchObject({ libelle: 'Maison', organisme: 'Banque' });
    }
  });

  it('un compte au nom de son organisme, renommé, renomme aussi ce qui s’affiche', () => {
    const solo = { values: [{ id: 'P|P', organisme: 'P', name: 'P', date: '2026-01-01', value: 1 }], flows: [] };
    const next = renameItem(merge(renamed, solo, 'Crowdlending').state, 'placement', 'P|P', 'Mes prêts participatifs');
    expect(organismeCounts(next.placements)).toEqual([['B', 2, 'B'], ['P', 1, 'Mes prêts participatifs']]);
    expect(nameTaken(next, 'placement', 'P|P', 'b')).toBe(true);
  });

  it('refuse un nom déjà utilisé', () => {
    expect(nameTaken(renamed, 'placement', 'B|PER', 'precaution')).toBe(true);
    expect(nameTaken(renamed, 'placement', 'B|PER', 'Livret A')).toBe(true);
    expect(nameTaken(renamed, 'placement', 'B|Livret A', 'Précaution')).toBe(false);
    expect(nameTaken(renamed, 'prets', 'auto', 'Maison')).toBe(true);
    expect(nameTaken(renamed, 'prets', 'auto', 'Voiture')).toBe(false);
  });
});

describe('site web d’un organisme', () => {
  it('n’accepte qu’une adresse https sans identifiant, et ajoute https au besoin', () => {
    expect(siteUrl(' www.exemple.fr/connexion ')).toBe('https://www.exemple.fr/connexion');
    for (const bad of ['http://exemple.fr', 'javascript:alert(1)', 'data:text/html,x', 'https://moi:secret@exemple.fr', 'exemple', '']) expect(siteUrl(bad)).toBeNull();
    expect(isValidState({ ...emptyState(), links: { A: 'https://exemple.fr/' } })).toBe(true);
    for (const bad of ['javascript:alert(1)', 'http://exemple.fr/', 5]) expect(isValidState({ ...emptyState(), links: { A: bad } })).toBe(false);
  });
  it('ouvre ailleurs, et échappe le nom', () => {
    const icon = siteIcon({ 'A"b': 'https://exemple.fr/' }, 'A"b');
    expect(icon).toContain('target="_blank" rel="noopener noreferrer"');
    expect(icon).toContain('A&#34;b');
    expect(siteIcon({}, 'constructor')).toBe('');
  });
  it('se retire, et suit la sauvegarde d’un seul organisme ou prêt', () => {
    const base = { ...emptyState(), placements: { x: { organisme: 'P', banque: 'B', name: 'x' } }, loans: { M: { name: 'M', organisme: 'L', schedule: [] } } };
    const state = setSite(setSite(base, 'B', 'https://b.fr/'), 'L', 'https://l.fr/');
    expect(extract(state, { organisme: 'B' }).links).toEqual({ B: 'https://b.fr/' });
    expect(extract(state, { loan: 'M' }).links).toEqual({ L: 'https://l.fr/' });
    expect(restorePart(setSite(state, 'B', ''), extract(state, { organisme: 'B' })).links).toEqual(state.links);
    expect(setSite(state, 'B', '').links).toEqual({ L: 'https://l.fr/' });
  });
});

describe('Nectaro', () => {
  // Données inventées, avec les colonnes de l'export.
  const operations = [
    ['2025-03-12', 'INVESTMENT', 'XX0000000002', -100],
    ['2025-03-10', 'PRINCIPAL', 'Remboursement', 200],
    ['2025-03-10', 'INTEREST', 'Intérêts', 10.12345],
    ['2025-03-10', 'TAXATION', 'Impôt', -0.50617],
    ['2025-02-01', 'REWARD', 'Prime', 20],
    ['2025-02-01', 'REWARD_TAXATION', 'Impôt sur la prime', -1],
    ['2025-01-02', 'INVESTMENT', 'XX0000000001', -800],
    ['2025-01-01', 'DEPOSIT', 'Virement', 1000],
  ];
  const workbook = (list) => [
    { sheet: 'Relevé de compte', data: [['Date', 'Type', 'Libellé', 'Montant'], ...list] },
    { sheet: 'Portefeuille', data: [['Code ISIN', 'Montant investi', 'Solde de clôture'], ['XX0000000001', 800, 600], ['XX0000000002', 100, 100], ['XX0000000003', 50, 0]] },
  ];

  it('reconstitue la valeur, les versements et le détail net d’impôt', () => {
    expect(isNectaro(workbook(operations))).toBe(true);
    expect(isNectaro([workbook(operations)[0]])).toBe(false);
    const r = readNectaro(workbook(operations));
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000]]);
    expect(r.values.at(-1)).toMatchObject({ id: 'Nectaro|Nectaro', date: '2025-03-12', value: 1028.62 });
    expect(r.details['Nectaro|Nectaro']).toMatchObject({ lent: 700, cash: 328.62, interest: 10.12, tax: 0.51, capital: 200, bonus: 19, openLoans: 2, closedLoans: 1 });
  });
  it('complète par périodes, mais refuse un premier import tronqué ou un type inconnu', () => {
    const first = readNectaro(workbook(operations.slice(4)));
    const all = readNectaro(workbook(operations.slice(0, 6)), first.details['Nectaro|Nectaro'].operations);
    expect(all.values.at(-1).value).toBe(1028.62);
    expect(() => readNectaro(workbook(operations.slice(0, 6)))).toThrow('incomplet');
    expect(() => readNectaro(workbook([['2025-01-01', 'AUTRE', '', 1]]))).toThrow('inconnu');
  });
});

describe('Afranga', () => {
  // Données inventées, avec les colonnes de l'export.
  const header = ['Date', 'ID de transaction', 'ID du prêt', 'Détails', 'Société de prêt partenaire', 'Montant brut', 'Retenue à la source %', 'Retenue à la source', 'Montant net'];
  const day = (d) => new Date(`2025-${d}T23:45:00Z`);
  const rows = [header,
    [day('04-01'), 7, null, 'Fonds retirés Lemonway transaction #2', null, null, null, null, -100],
    [day('03-01'), 6, '2', 'Investissements dans des prêts Invest in loan #2', 'X', null, null, null, -300],
    [day('02-01'), 5, '1', 'Intérêts reçus Installment repayment loan #1', 'X', 20, 10, 2, 18],
    [day('02-01'), 4, '1', 'Principal reçu Installment repayment loan #1', 'X', null, null, null, 500],
    [day('01-15'), 3, null, 'Bonus d’inscription Registration bonus payment', null, null, null, null, 25],
    [day('01-10'), 2, '1', 'Investissements dans des prêts Invest in loan #1', 'X', null, null, null, -500],
    [day('01-01'), 1, null, 'Fonds déposés Lemonway transaction #1', null, null, null, null, 1000],
  ];
  it('reconstitue la valeur et le détail, intérêts nets de la retenue', () => {
    expect(isAfranga(rows)).toBe(true);
    const r = readAfranga(rows);
    expect(r.flows.map((f) => [f.date, f.kind, f.amount])).toEqual([['2025-01-01', 'versement', 1000], ['2025-04-01', 'retrait', 100]]);
    expect(r.values.at(-1)).toMatchObject({ id: 'Afranga|Afranga', value: 943 });
    expect(r.details['Afranga|Afranga']).toMatchObject({ lent: 300, cash: 643, interest: 20, tax: 2, capital: 500, bonus: 25, openLoans: 1, closedLoans: 1 });
  });
  it('complète par périodes, mais refuse un premier import tronqué ou une opération inconnue', () => {
    const known = readAfranga([header, ...rows.slice(3)]).details['Afranga|Afranga'].operations;
    expect(readAfranga(rows.slice(0, 5), known).values.at(-1).value).toBe(943);
    expect(() => readAfranga(rows.slice(0, 5))).toThrow('incomplet');
    expect(() => readAfranga([header, [day('01-01'), 1, null, 'Autre chose', null, null, null, null, 1]])).toThrow('inconnu');
  });
});

describe('Debitum', () => {
  // Données inventées, avec les colonnes de l'export.
  const header = ['Date', 'Transaction ID', 'Asset ID', 'Transaction Type', 'Total Turnover', 'Principal Invested', 'Principal Repaid',
    'Interest Repaid', 'Penalty Repaid', 'Interest Boost Repaid'];
  const line = (date, type, asset, total, ...parts) => [date, 't', asset, type, total, null, ...parts];
  const rows = [
    line('2025-01-01', 'DEPOSIT', null, 1000),
    line('2025-01-02', 'SUBSCRIPTION', 'a', -400),
    line('2025-01-03', 'INVESTMENT', 'a', -400),
    line('2025-01-03', 'INVESTMENT', 'b', -100),
    line('2025-01-03', 'AFFILIATE', 'a', 4, 400),
    line('2025-02-01', 'REPAYMENT', 'b', 101.6, 100, 1, 0.5, 0.1),
    line('2025-02-01', 'REPAYMENT', 'a', 2.5, null, 2.5),
    line('2025-02-01', 'TAX', 'a', -0.2),
    ['TOTAL', null, null, null, -1, -500],
  ];
  const workbook = (list) => [{ sheet: 'Overview', data: [['ACCOUNT STATEMENT']] }, { sheet: 'Detailed Balance', data: [header, ...list] }];

  it('ignore les réservations et sépare capital, intérêts, impôt et primes', () => {
    expect(isDebitum(workbook(rows))).toBe(true);
    const r = readDebitum(workbook(rows));
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000]]);
    expect(r.values.at(-1).value).toBe(1007.9);
    expect(r.details['Debitum|Debitum']).toMatchObject({ lent: 400, cash: 607.9, capital: 100, interest: 4, tax: 0.2, bonus: 4.1, openLoans: 1, closedLoans: 1 });
    expect(r.details['Debitum|Debitum'].operations.filter((o) => o[1] === 'T')).toHaveLength(1);
  });
  it('complète par périodes, et refuse un export tronqué, un type inconnu ou un total inexpliqué', () => {
    const known = readDebitum(workbook(rows.slice(0, 5))).details['Debitum|Debitum'].operations;
    expect(readDebitum(workbook(rows.slice(2)), known).values.at(-1).value).toBe(1007.9);
    expect(() => readDebitum(workbook(rows.slice(2)))).toThrow('incomplet');
    expect(() => readDebitum(workbook([line('2025-01-01', 'AUTRE', null, 1)]))).toThrow('inconnu');
    expect(() => readDebitum(workbook([line('2025-01-01', 'REPAYMENT', 'a', 5, 1)]))).toThrow('détail');
  });
});

describe('Bondora', () => {
  // Données inventées, sous le résumé et les colonnes de l'export.
  const rows = [
    ['01/03/2025', 'Paiement SEPA', 1000, null, 1000],
    ['01/03/2025', 'Classic - Objectif', 1000, null, 1000],
    ['02/03/2025', 'Rendements de Go & Grow', 0.16, null, 1000.16],
    ['03/04/2025', 'Paiement SEPA', null, 100, 900.16],
  ];
  const workbook = (list) => [{ sheet: 'Data', data: [['Titulaire', null, null, 'Résumé'], ['Jour du paiement', 'Type de paiement', 'Rentrant', 'Sortant', 'Solde'], ...list] }];

  it('suit le solde, et ignore les déplacements entre objectifs', () => {
    expect(isBondora(workbook(rows))).toBe(true);
    const r = readBondora(workbook(rows));
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 100]]);
    expect(r.values.at(-1).value).toBe(900.16);
    expect(r.details['Bondora|Bondora']).toMatchObject({ interest: 0.16 });
  });
  it('complète par périodes, et refuse un export tronqué, un type inconnu ou un solde incohérent', () => {
    const known = readBondora(workbook(rows.slice(0, 3))).details['Bondora|Bondora'].operations;
    expect(readBondora(workbook(rows.slice(2)), known).values.at(-1).value).toBe(900.16);
    expect(() => readBondora(workbook(rows.slice(2)))).toThrow('incomplet');
    expect(() => readBondora(workbook([...rows, ['04/04/2025', 'Frais', null, 1, 899.16]]))).toThrow('inconnu');
    expect(() => readBondora(workbook([...rows, ['04/04/2025', 'Paiement SEPA', 5, null, 999]]))).toThrow('incohérent');
  });
});

describe('Lendermarket', () => {
  // Données inventées, avec les colonnes de l'export.
  const header = ['Record Date', 'Entry Date', 'Loan ID', 'Investment ID', 'Loan Originator', 'Payment Type', 'Amount', 'Balance', 'Currency'];
  const line = (date, investment, type, amount) => [date, date, '', investment, 'X', type, amount, '', 'EUR'];
  const rows = [header,
    line('2025-01-01', '', 'Deposit', '1000.00'),
    line('2025-01-01', '', 'Campaign rewards and Bonuses', '10.00'),
    line('2025-01-02', 'a', 'Investment', '-500.00'),
    line('2025-01-02', 'b', 'Investment', '-100.00'),
    line('2025-02-01', 'b', 'Loan repayment principal received', '60.00'),
    line('2025-02-01', 'b', 'Loan buyback principal received', '40.00'),
    line('2025-02-01', 'b', 'Loan repayment interest received', '1.00'),
    line('2025-02-01', 'b', 'Loan buyback delayed interest received', '0.50'),
  ];

  it('reconstitue la valeur et n’enregistre qu’un total par jour et par type', () => {
    expect(isLendermarket(rows)).toBe(true);
    const r = readLendermarket(rows);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000]]);
    expect(r.values.at(-1).value).toBe(1011.5);
    expect(r.details['Lendermarket|Lendermarket']).toMatchObject({ lent: 500, cash: 511.5, capital: 100, interest: 1.5, bonus: 10, openLoans: 1, closedLoans: 1 });
    expect(r.details['Lendermarket|Lendermarket'].operations).toHaveLength(5);
  });
  it('sans les achats dans le fichier, ne compte pas les prêts ; refuse un type inconnu', () => {
    const reward = line('2025-01-15', '', 'Campaign rewards and Bonuses', '1.00');
    const known = readLendermarket([...rows.slice(0, 5), reward]).details['Lendermarket|Lendermarket'].operations;
    const next = readLendermarket([header, reward, ...rows.slice(5)], known);
    expect(next.values.at(-1).value).toBe(1012.5);
    expect(next.details['Lendermarket|Lendermarket'].openLoans).toBeUndefined();
    expect(() => readLendermarket([header, line('2025-01-01', '', 'Autre', '1')])).toThrow('inconnu');
  });
});

describe('Maclear', () => {
  const header = ['\uFEFFDate', 'Details', 'Amount', 'Currency'];
  const line = (day, details, amount) => [`${day} 10:00:00`, details, amount, 'EUR'];
  const rows = [header, line('01.03.2025', 'Withdraw', '-100.00'), line('01.02.2025', 'Principal repayment PJ1 X', '+530.00'),
    line('01.02.2025', 'Interest payment PJ1 X', '+10.00'), line('03.01.2025', 'Secondary market profit PJ2 Y', '+29.00'),
    line('03.01.2025', 'Secondary market buy PJ2 Y', '-471.00'), line('02.01.2025', 'Investment PJ1 X', '-500.00'),
    ['02.01.2025 10:00:01', 'Investment PJ1 X', '-30.00', 'EUR'], line('02.01.2025', 'Reserved PJ1 X', '-500.00'), line('01.01.2025', 'Deposit', '+1000.00')];
  const id = 'Maclear|Maclear';

  it('compte en prime la petite ligne offerte et la remise du marché secondaire', () => {
    expect(isMaclear(rows)).toBe(true);
    const r = readMaclear(rows);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 100]]);
    expect(r.values.at(-1).value).toBe(969);
    expect(r.details[id]).toMatchObject({ lent: 500, cash: 469, capital: 530, interest: 10, bonus: 59, openLoans: 1, closedLoans: 1 });
  });
  it('remplace ce qui venait de l’ancien résumé, même daté plus tard', () => {
    const old = { values: [{ id, organisme: 'Maclear', name: 'Maclear', date: '2026-01-01', value: 5 }],
      flows: [{ id, organisme: 'Maclear', name: 'Maclear', date: '2026-01-01', kind: 'versement', amount: 4 }],
      details: { [id]: { date: '2026-01-01', operations: [['2026-01-01', 'S', '2025-01-01', 500]] } } };
    const before = merge(emptyState(), old, 'Crowdlending').state;
    const { state } = merge(before, readMaclear(rows, before.placements[id].details.operations), 'Crowdlending');
    expect(state.values.map((v) => v.date)).not.toContain('2026-01-01');
    expect(state.flows.map((f) => f.amount)).toEqual([1000, 100]);
    expect(state.placements[id].details.date).toBe('2025-03-01');
    expect(isValidState(state)).toBe(true);
  });
  it('refuse le résumé non daté et un type inconnu', () => {
    expect(refusal([['Summary transaction', 'Amount', 'Currency'], ['Opening balance (01.01.2025)', '0', 'EUR']])).toContain('transactions');
    expect(() => readMaclear([header, line('01.01.2025', 'Autre PJ1', '1')])).toThrow('inconnu');
    expect(isMaclear([header, line('01.01.2025', 'Deposit', '1')])).toBe(false);
  });
});

describe('Loanch', () => {
  const header = ['id', 'date', 'amount', 'transaction_type', 'investment_id', 'loan_id'];
  const line = (date, amount, type, investment = '') => ['x', date, amount, type, investment, investment];
  const rows = [header, line(45658, 1000, 'Deposit'), line(45659, -300, 'Placed Investment', 'a'), line(45659, -200, 'Placed Investment', 'b'),
    line(45690, 200, 'Paid principal', 'b'), line(45690, 2.5, 'Paid interest', 'b'), line(45690, 5, 'Bonus')];

  it('lit les dates Excel et reconstitue valeur, prêts et primes', () => {
    expect(isLoanch(rows)).toBe(true);
    const r = readLoanch(rows);
    expect(r.flows.map((f) => [f.date, f.kind, f.amount])).toEqual([['2025-01-01', 'versement', 1000]]);
    expect(r.values.at(-1).value).toBe(1007.5);
    expect(r.details['Loanch|Loanch']).toMatchObject({ lent: 300, cash: 707.5, capital: 200, interest: 2.5, bonus: 5, openLoans: 1, closedLoans: 1 });
  });
  it('accepte un CSV et refuse un type inconnu', () => {
    const csv = readLoanch(rows.map((r) => r.map(String)));
    expect(csv.values.at(-1).value).toBe(1007.5);
    expect(() => readLoanch([header, line(45658, 1, 'Autre')])).toThrow('inconnu');
  });
});

describe('Modena', () => {
  const header = ['Transaction type', 'Date', 'Amount'];
  const rows = [header, ['Vault Daily Revenue', '2025-01-03', '0.3333'], ['Vault Daily Revenue', '2025-01-02', '0.3333'],
    ['Signup Bonus', '2025-01-02', '0.5'], ['Deposit', '2025-01-01', '1000.0']];

  it('lit un relevé du plus récent au plus ancien, sans perdre les décimales', () => {
    expect(isModena(rows)).toBe(true);
    const r = readModena(rows);
    expect(r.flows.map((f) => [f.date, f.kind, f.amount])).toEqual([['2025-01-01', 'versement', 1000]]);
    expect(r.values.map((v) => v.value)).toEqual([1000, 1000.83, 1001.17]);
    expect(r.details['Modena|Modena']).toMatchObject({ cash: 1001.17, interest: 0.67, bonus: 0.5 });
  });
  it('ne prend pas un autre fichier à trois colonnes et refuse un type inconnu', () => {
    expect(isModena([header, ['Achat', '2025-01-01', '1']])).toBe(false);
    expect(() => readModena([header, ['Autre', '2025-01-01', '1']])).toThrow('inconnu');
  });
});

describe('Mintos', () => {
  const header = ['Date', 'ID de transaction :', 'Détails', 'Mouvement', 'Solde', 'Devise', 'Type de paiement'];
  const line = (date, type, amount, detail = type) => [`${date} 10:00:00`, 'x', detail, amount, '0', 'EUR', type];
  const loan = 'ISIN: LV000 (Prêt 1-01) libellé';
  const rows = [header,
    line('2025-01-01', 'Dépôt par carte %REFERENCE%, après des frais de %FEE_AMOUNT% %FEE_ABBREVIATION%', '1000', 'Dépôt par carte abc, après des frais de 20.00 EUR'),
    line('2025-01-02', 'Investissement', '-10.000000001', loan), line('2025-01-02', 'Investissement', '-50', 'ISIN: LV000 (Prêt 2-02) libellé'),
    line('2025-02-01', 'Principal perçu', '10', loan), line('2025-02-01', 'Intérêt perçu', '1.00', loan),
    line('2025-02-01', 'Tax withholding', '-0.05', loan), line('2025-02-01', 'Transaction sur le marché secondaire', '20', loan),
    line('2025-02-01', 'Frais du marché secondaire', '-0.20', loan), line('2025-02-01', 'Bonus', '5')];

  it('compte les frais de dépôt, la retenue et les ventes, et ignore les restes d’arrondi', () => {
    expect(isMintos(rows)).toBe(true);
    const r = readMintos(rows);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1020]]);
    expect(r.values.at(-1).value).toBe(1005.75);
    expect(r.details['Mintos|Mintos']).toMatchObject({ lent: 30, cash: 975.75, capital: 30, interest: 1, tax: 0.05, bonus: 5, openLoans: 1, closedLoans: 1 });
  });
  it('refuse un type inconnu et une autre monnaie', () => {
    expect(() => readMintos([header, line('2025-01-01', 'Autre', '1')])).toThrow('inconnu');
    expect(() => readMintos([header, ['2025-01-01', 'x', '', '1', '1', 'USD', 'Dépôts']])).toThrow('euros');
  });
});

describe('Monefit', () => {
  const header = ['Date', 'Détails', 'Montant', 'Frais', 'Patrimoine total', 'Devise', 'Compte'];
  const line = (date, type, amount, fee = '0') => [date, type, amount, fee, '0', 'EUR', 'Principal'];
  const rows = [header, line('03.01.2025', 'Fonds retirés', '-100.00000000', '1'), line('02.01.2025', 'Gains perçus', '0.25000000'),
    line('01.01.2025', 'Bonus', '12.50000000'), line('01.01.2025', 'Fonds ajoutés', '1000.00000000')];

  it('tient compte des gains, des bonus, des retraits et des frais', () => {
    expect(isMonefit(rows)).toBe(true);
    const r = readMonefit(rows);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 100]]);
    expect(r.values.map((v) => v.value)).toEqual([1012.5, 1012.75, 911.75]);
    expect(r.details['Monefit|Monefit']).toMatchObject({ cash: 911.75, interest: 0.25, bonus: 12.5 });
  });
  it('refuse un type inconnu et une autre monnaie', () => {
    expect(() => readMonefit([header, line('01.01.2025', 'Autre', '1')])).toThrow('inconnu');
    expect(() => readMonefit([header, ['01.01.2025', 'Bonus', '1', '0', '1', 'USD', 'Principal']])).toThrow('euros');
  });
});

describe('Twino', () => {
  const header = ['Processing Date', 'Transaction ID', 'Type', 'Description', 'Loan Number', 'ISIN', 'Amount, EUR', 'Wallet'];
  const line = (date, type, detail, amount, loan = '') => [date, 'x', type, detail, loan, loan, amount, 'FLEXI'];
  const sheets = (...lines) => [{ sheet: 'Summary', data: [['Account statement']] }, { sheet: 'Statement', data: [['Statement prepared on'], header, ...lines] }];
  const file = sheets(line(45690, 'REPAYMENT', 'INTEREST', '1', 'a'), line(45690, 'REPAYMENT', 'WITHHOLDING_TAX', '-0.05', 'a'),
    line(45690, 'EARLY_FULL_REPAYMENT', 'PRINCIPAL', '100', 'a'), line(45659, 'BUY_SHARES', 'PRINCIPAL', '-100', 'a'),
    line(45659, 'BUY_SHARES', 'PRINCIPAL', '-300', 'b'), line(45658, 'WALLET_TRANSFER', 'TRANSFER', '-500'),
    line(45658, 'WALLET_TRANSFER', 'TRANSFER', '500'), line(45658, 'FUNDING', null, '500'));

  it('ignore les transferts entre portefeuilles et reconstitue valeur et prêts', () => {
    expect(isTwino(file)).toBe(true);
    const r = readTwino(file);
    expect(r.flows.map((f) => [f.date, f.kind, f.amount])).toEqual([['2025-01-01', 'versement', 500]]);
    expect(r.values.at(-1).value).toBe(500.95);
    expect(r.details['Twino|Twino']).toMatchObject({ lent: 300, cash: 200.95, capital: 100, interest: 1, tax: 0.05, openLoans: 1, closedLoans: 1 });
  });
  it('refuse un type inconnu', () => {
    expect(() => readTwino(sheets(line(45658, 'AUTRE', 'FEE', '-1')))).toThrow('inconnu');
  });
});

describe('Trade Republic', () => {
  const header = ['datetime', 'date', 'account_type', 'category', 'type', 'amount', 'fee', 'tax', 'currency'];
  const line = (day, type, amount, tax = null, category = 'CASH') => [`${day}T08:00:00.000Z`, day, 'DEFAULT', category, type, amount, null, tax, 'EUR'];
  const rows = [header, line('2025-01-01', 'CUSTOMER_INBOUND', '1000.000000'), line('2025-02-01', 'INTEREST_PAYMENT', '2.000000', '-0.60'),
    line('2025-03-31', 'INTEREST_PAYMENT', '0.000000', '-0.10'), line('2025-04-01', 'TRANSFER_OUTBOUND', '-100')];

  it('lit les colonnes par leur titre et retient les intérêts bruts et l’impôt', () => {
    expect(isTradeRepublic(rows)).toBe(true);
    const r = readTradeRepublic(rows);
    expect(r.flows.map((f) => [f.kind, f.amount])).toEqual([['versement', 1000], ['retrait', 100]]);
    expect(r.values.at(-1).value).toBe(901.3);
    expect(r.details['Trade Republic|Trade Republic']).toMatchObject({ cash: 901.3, interest: 2, tax: 0.7 });
  });
  it('refuse les achats de titres', () => {
    expect(() => readTradeRepublic([header, line('2025-01-01', 'BUY', '-10', null, 'TRADING')])).toThrow('non prise en charge');
  });
});
