// Calculs, données et affichage. Les imports des organismes sont dans formats.test.js.
import { describe, expect, it } from 'vitest';
import { bell, bulb, isStale, lastDataOf, staleData } from '../src/alerts.js';
import { byBank, holderOf, knownBanks, nameOf, organismeCounts } from '../src/banks.js';
import { OTHERS, slices } from '../src/donut.js';
import { toCsv } from '../src/export.js';
import { extractRecords, findHeaderRow, guessMapping, headersOf } from '../src/import.js';
import { siteIcon, siteUrl } from '../src/links.js';
import { byYear, insuranceIncluded, isSchedule, loanCurves, loanRate, loanSummary, readSchedule } from '../src/loans.js';
import { averageReturn, monthlyReturns, periodGain, periodReturn } from '../src/months.js';
import { decodeText, parseCsv, parseDate, parseNumber } from '../src/parse.js';
import { analyse, totals, xirr } from '../src/perf.js';
import { nameTaken } from '../src/rename.js';
import { routeOf } from '../src/router.js';
import { emptyState, extract, merge, recordImport, removeLoan, renameItem, restorePart, setLoan, setSite, updatePlacement } from '../src/store.js';
import { basisOf } from '../src/taxes.js';
import { isValidState } from '../src/validate.js';
import { formatVersion } from '../version.js';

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
    expect(merge(once.state, extractRecords(rows, profile), 'Crowdlending')).toMatchObject({ added: 0, updated: 0 });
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
    expect(routeOf('#/banque/Ma%20Banque')).toEqual({ page: 'banque', name: 'Ma Banque' });
    expect(routeOf('#/prets/Maison%20neuve')).toEqual({ page: 'prets', name: 'Maison neuve' });
    for (const bad of ['#/constructor', '#/organisme/%', '#/banque']) expect(routeOf(bad)).toEqual({ page: 'accueil' });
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

