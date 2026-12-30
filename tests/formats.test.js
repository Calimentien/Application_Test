// Imports des organismes. Un relevé décrit avec releve() se contrôle par une entrée dans RELEVES : un export inventé
// avec les colonnes d'origine, et ce qu'on doit y lire. Les refus communs sont vérifiés pour tous d'un coup.
import { describe, expect, it } from 'vitest';
import { refusal } from '../src/formats/index.js';
import { analyseAll } from '../src/perf.js';
import { emptyState, merge } from '../src/store.js';
import { knownTaxes } from '../src/taxes.js';
import { isValidState } from '../src/validate.js';
import { formatFor, lire } from './lire.js';

const EUR = 'EUR';
const day = (d) => new Date(`2025-${d}T23:45:00Z`);
const detailsOf = (result) => Object.values(result.details)[0];
const flowsOf = (result) => result.flows.map((f) => [f.kind, f.amount]);

const mintosLoan = 'ISIN: LV000 (Prêt 1-01) libellé';
const RELEVES = {
  // Du plus récent au plus ancien.
  Bienprêter: {
    rows: [['Opération', 'N°Contrat', 'Date', 'Montant', 'Capital remboursé', 'Intérêts remboursés', 'Prélèvements fiscaux et sociaux'],
      ['Retrait de fonds', null, '01/03/2025', -50], ['Prélèvements fiscaux', null, '01/02/2025', -3],
      ['Remboursement mensuel (new)', 'C1', '01/02/2025', 110, 100, 10, 3], ['Intention de prêt acceptée', 'C1', '02/01/2025', -300],
      ['Dépôt de fonds', null, '01/01/2025', 500]],
    flows: [['versement', 500], ['retrait', 50]], values: [500, 500, 507, 457],
    details: { lent: 200, cash: 257, interest: 10, tax: 3, capital: 100, openLoans: 1 },
  },
  // Deux versements le même jour restent distincts.
  Swaper: {
    rows: [['Booking date', 'Transaction type', 'Amount', 'Loan number', 'Loan originator'],
      ['2025-01-01', 'FUNDING', 200], ['2025-01-01', 'FUNDING', 300], ['2025-01-02', 'INVESTMENT', -300, 'L1'],
      ['2025-02-01', 'REPAYMENT_PRINCIPAL', 100, 'L1'], ['2025-02-01', 'REPAYMENT_INTEREST', 4, 'L1']],
    flows: [['versement', 200], ['versement', 300]], values: [500, 500, 504],
    details: { lent: 200, cash: 304, interest: 4, capital: 100, openLoans: 1, closedLoans: 0 },
  },
  PeerBerry: {
    rows: [['ID', 'Date', 'Type', 'Amount', 'Currency', 'Loan ID', 'Loan Status'],
      [5, '2025-03-01', 'BUYBACK_INTEREST', '2.00', EUR, 11], [4, '2025-03-01', 'BUYBACK_PRINCIPAL', '300.00', EUR, 11],
      [3, '2025-02-01', 'INVESTMENT', '-300.00', EUR, 11], [2, '2025-01-02', 'WITHDRAWAL', '-100.00', EUR, 0], [1, '2025-01-01', 'DEPOSIT', '1000.00', EUR, 0]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1000, 900, 900, 902],
    details: { lent: 0, cash: 902, interest: 2, capital: 300, closedLoans: 1 },
  },
  // Montants tous positifs, lignes dans le désordre, et la part de capital d'un remboursement à deviner.
  Hive5: {
    rows: [['Date', 'ID', 'Payment type', 'Investment ID', 'Amount', 'Currency'],
      [day('03-01'), 6, 'Repayment', 11, 303, EUR], [day('02-01'), 3, 'Repayment', 11, 3, EUR], [day('01-01'), 2, 'Investment', 11, 300, EUR],
      [day('01-01'), 1, 'Deposit', '---', 1000, EUR], [day('03-01'), 5, 'Repayment', 12, 100, EUR], [day('03-01'), 4, 'Investment', 12, 200, EUR],
      [day('03-01'), 7, 'Repayment', '---', 0.5, EUR], [day('04-01'), 8, 'Withdrawal', '---', 400, EUR]],
    flows: [['versement', 1000], ['retrait', 400]], values: [1000, 1003, 1006.5, 606.5],
    details: { lent: 100, capital: 400, interest: 6.5, openLoans: 1, closedLoans: 1, cash: 506.5 },
  },
  Afranga: {
    rows: [['Date', 'ID de transaction', 'ID du prêt', 'Détails', 'Montant brut', 'Retenue à la source %', 'Retenue à la source', 'Montant net'],
      [day('04-01'), 7, null, 'Fonds retirés Lemonway #2', null, null, null, -100], [day('03-01'), 6, '2', 'Investissements dans des prêts #2', null, null, null, -300],
      [day('02-01'), 5, '1', 'Intérêts reçus loan #1', 20, 10, 2, 18], [day('02-01'), 4, '1', 'Principal reçu loan #1', null, null, null, 500],
      [day('01-15'), 3, null, 'Bonus d’inscription', null, null, null, 25], [day('01-10'), 2, '1', 'Investissements dans des prêts #1', null, null, null, -500],
      [day('01-01'), 1, null, 'Fonds déposés Lemonway #1', null, null, null, 1000]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1000, 1000, 1025, 1043, 1043, 943],
    details: { lent: 300, cash: 643, interest: 20, tax: 2, capital: 500, bonus: 25, openLoans: 1, closedLoans: 1 },
  },
  // Sous un résumé ; un déplacement entre objectifs ne change pas le solde.
  Bondora: {
    workbook: true,
    rows: [['Titulaire', null, null, 'Résumé'], ['Jour du paiement', 'Type de paiement', 'Rentrant', 'Sortant', 'Solde'],
      ['01/03/2025', 'Paiement SEPA', 1000, null, 1000], ['01/03/2025', 'Classic - Objectif', 1000, null, 1000],
      ['02/03/2025', 'Rendements de Go & Grow', 0.16, null, 1000.16], ['03/04/2025', 'Paiement SEPA', null, 100, 900.16]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1000, 1000.16, 900.16], details: { interest: 0.16 },
  },
  // Les réservations (« SUBSCRIPTION ») ne comptent pas.
  Debitum: {
    workbook: true,
    rows: [['Date', 'Asset ID', 'Transaction Type', 'Total Turnover', 'Principal Repaid', 'Interest Repaid', 'Penalty Repaid', 'Interest Boost Repaid'],
      ['2025-01-01', null, 'DEPOSIT', 1000], ['2025-01-02', 'a', 'SUBSCRIPTION', -400], ['2025-01-03', 'a', 'INVESTMENT', -400], ['2025-01-03', 'b', 'INVESTMENT', -100],
      ['2025-01-03', 'a', 'AFFILIATE', 4], ['2025-02-01', 'b', 'REPAYMENT', 101.6, 100, 1, 0.5, 0.1], ['2025-02-01', 'a', 'REPAYMENT', 2.5, null, 2.5],
      ['2025-02-01', 'a', 'TAX', -0.2], ['TOTAL', null, null, -1]],
    flows: [['versement', 1000]], values: [1000, 1004, 1007.9],
    details: { lent: 400, cash: 607.9, capital: 100, interest: 4, tax: 0.2, bonus: 4.1, openLoans: 1, closedLoans: 1 },
  },
  Nectaro: {
    workbook: true,
    rows: [['Date', 'Type', 'Libellé', 'Montant'], ['2025-03-12', 'INVESTMENT', 'XX2', -100], ['2025-03-10', 'PRINCIPAL', 'Remboursement', 200],
      ['2025-03-10', 'INTEREST', 'Intérêts', 10.12345], ['2025-03-10', 'TAXATION', 'Impôt', -0.50617], ['2025-02-01', 'REWARD', 'Prime', 20],
      ['2025-02-01', 'REWARD_TAXATION', 'Impôt sur la prime', -1], ['2025-01-02', 'INVESTMENT', 'XX1', -800], ['2025-01-01', 'DEPOSIT', 'Virement', 1000]],
    others: [[['Code ISIN', 'Montant investi', 'Solde de clôture'], ['XX1', 800, 600], ['XX2', 100, 100], ['XX3', 50, 0]]],
    flows: [['versement', 1000]], values: [1000, 1000, 1019, 1028.62, 1028.62],
    details: { lent: 700, cash: 328.62, interest: 10.12, tax: 0.51, capital: 200, bonus: 19, openLoans: 2, closedLoans: 1 },
  },
  Lendermarket: {
    rows: [['Record Date', 'Investment ID', 'Loan Originator', 'Payment Type', 'Amount', 'Currency'],
      ['2025-01-01', '', 'X', 'Deposit', '1000.00'], ['2025-01-01', '', 'X', 'Campaign rewards and Bonuses', '10.00'],
      ['2025-01-02', 'a', 'X', 'Investment', '-500.00'], ['2025-01-02', 'b', 'X', 'Investment', '-100.00'],
      ['2025-02-01', 'b', 'X', 'Loan repayment principal received', '60.00'], ['2025-02-01', 'b', 'X', 'Loan buyback principal received', '40.00'],
      ['2025-02-01', 'b', 'X', 'Loan repayment interest received', '1.00'], ['2025-02-01', 'b', 'X', 'Loan buyback delayed interest received', '0.50']],
    flows: [['versement', 1000]], values: [1010, 1010, 1011.5],
    details: { lent: 500, cash: 511.5, capital: 100, interest: 1.5, bonus: 10, openLoans: 1, closedLoans: 1 },
    operations: 5, // un total par jour et par type
  },
  Loanch: {
    rows: [['id', 'date', 'amount', 'transaction_type', 'investment_id', 'loan_id'], ['x', 45658, 1000, 'Deposit'], ['x', 45659, -300, 'Placed Investment', 'a'],
      ['x', 45659, -200, 'Placed Investment', 'b'], ['x', 45690, 200, 'Paid principal', 'b'], ['x', 45690, 2.5, 'Paid interest', 'b'], ['x', 45690, 5, 'Bonus']],
    flows: [['versement', 1000]], values: [1000, 1000, 1007.5],
    details: { lent: 300, cash: 707.5, capital: 200, interest: 2.5, bonus: 5, openLoans: 1, closedLoans: 1 },
  },
  // La petite ligne d'investissement offerte et la remise du marché secondaire comptent en prime.
  Maclear: {
    rows: [['\uFEFFDate', 'Details', 'Amount', 'Currency'], ['01.03.2025 10:00:00', 'Withdraw', '-100.00', EUR],
      ['01.02.2025 10:00:00', 'Principal repayment PJ1 X', '+530.00', EUR], ['01.02.2025 10:00:00', 'Interest payment PJ1 X', '+10.00', EUR],
      ['03.01.2025 10:00:00', 'Secondary market profit PJ2 Y', '+29.00', EUR], ['03.01.2025 10:00:00', 'Secondary market buy PJ2 Y', '-471.00', EUR],
      ['02.01.2025 10:00:00', 'Investment PJ1 X', '-500.00', EUR], ['02.01.2025 10:00:01', 'Investment PJ1 X', '-30.00', EUR],
      ['02.01.2025 10:00:00', 'Reserved PJ1 X', '-500.00', EUR], ['01.01.2025 10:00:00', 'Deposit', '+1000.00', EUR]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1000, 1030, 1059, 1069, 969],
    details: { lent: 500, cash: 469, capital: 530, interest: 10, bonus: 59, openLoans: 1, closedLoans: 1 },
  },
  // Les frais de carte font partie du dépôt ; un reste d'arrondi n'est pas un prêt en cours.
  Mintos: {
    rows: [['Date', 'Détails', 'Mouvement', 'Solde', 'Devise', 'Type de paiement'],
      ['2025-01-01 10:00:00', 'Dépôt par carte abc, après des frais de 20.00 EUR', '1000', '0', EUR, 'Dépôt par carte %REFERENCE%, après des frais de %FEE_AMOUNT%'],
      ['2025-01-02 10:00:00', mintosLoan, '-10.00000002', '0', EUR, 'Investissement'], ['2025-01-02 10:00:00', 'ISIN: LV000 (Prêt 2-02) libellé', '-50', '0', EUR, 'Investissement'],
      ['2025-02-01 10:00:00', mintosLoan, '10', '0', EUR, 'Principal perçu'], ['2025-02-01 10:00:00', mintosLoan, '1.00', '0', EUR, 'Intérêt perçu'],
      ['2025-02-01 10:00:00', mintosLoan, '-0.05', '0', EUR, 'Tax withholding'], ['2025-02-01 10:00:00', mintosLoan, '20', '0', EUR, 'Transaction sur le marché secondaire'],
      ['2025-02-01 10:00:00', mintosLoan, '-0.20', '0', EUR, 'Frais du marché secondaire'], ['2025-02-01 10:00:00', 'Bonus', '5', '0', EUR, 'Bonus']],
    flows: [['versement', 1020]], values: [1000, 1000, 1005.75],
    details: { lent: 30, cash: 975.75, capital: 30, interest: 1, tax: 0.05, bonus: 5, openLoans: 1, closedLoans: 1 },
  },
  Modena: {
    rows: [['Transaction type', 'Date', 'Amount'], ['Vault Daily Revenue', '2025-01-03', '0.3333'], ['Vault Daily Revenue', '2025-01-02', '0.3333'],
      ['Signup Bonus', '2025-01-02', '0.5'], ['Deposit', '2025-01-01', '1000.0']],
    flows: [['versement', 1000]], values: [1000, 1000.83, 1001.17], details: { cash: 1001.17, interest: 0.67, bonus: 0.5 },
  },
  Monefit: {
    rows: [['Date', 'Détails', 'Montant', 'Frais', 'Patrimoine total', 'Devise'], ['03.01.2025', 'Fonds retirés', '-100.00000000', '1', '0', EUR],
      ['02.01.2025', 'Gains perçus', '0.25000000', '0', '0', EUR], ['01.01.2025', 'Bonus', '12.50000000', '0', '0', EUR], ['01.01.2025', 'Fonds ajoutés', '1000.00000000', '0', '0', EUR]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1012.5, 1012.75, 911.75], details: { cash: 911.75, interest: 0.25, bonus: 12.5 },
  },
  // Les transferts entre portefeuilles ne comptent pas.
  Twino: {
    workbook: true,
    rows: [['Statement prepared on'], ['Processing Date', 'Type', 'Description', 'Loan Number', 'ISIN', 'Amount, EUR', 'Wallet'],
      [45690, 'REPAYMENT', 'INTEREST', 'a', 'a', '1'], [45690, 'REPAYMENT', 'WITHHOLDING_TAX', 'a', 'a', '-0.05'], [45690, 'EARLY_FULL_REPAYMENT', 'PRINCIPAL', 'a', 'a', '100'],
      [45659, 'BUY_SHARES', 'PRINCIPAL', 'a', 'a', '-100'], [45659, 'BUY_SHARES', 'PRINCIPAL', 'b', 'b', '-300'],
      [45658, 'WALLET_TRANSFER', 'TRANSFER', '', '', '-500'], [45658, 'WALLET_TRANSFER', 'TRANSFER', '', '', '500'], [45658, 'FUNDING', null, '', '', '500']],
    flows: [['versement', 500]], values: [500, 500, 500.95],
    details: { lent: 300, cash: 200.95, capital: 100, interest: 1, tax: 0.05, openLoans: 1, closedLoans: 1 },
  },
  'Trade Republic': {
    rows: [['datetime', 'category', 'type', 'amount', 'fee', 'tax', 'currency'], ['2025-01-01T08:00:00.000Z', 'CASH', 'CUSTOMER_INBOUND', '1000.000000', null, null, EUR],
      ['2025-02-01T08:00:00.000Z', 'CASH', 'INTEREST_PAYMENT', '2.000000', null, '-0.60', EUR], ['2025-03-31T08:00:00.000Z', 'CASH', 'INTEREST_PAYMENT', '0.000000', null, '-0.10', EUR],
      ['2025-04-01T08:00:00.000Z', 'CASH', 'TRANSFER_OUTBOUND', '-100', null, null, EUR]],
    flows: [['versement', 1000], ['retrait', 100]], values: [1000, 1001.4, 1001.3, 901.3], details: { cash: 901.3, interest: 2, tax: 0.7 },
  },
};

const fileOf = ({ workbook, others = [] }, rows) => (workbook ? [[['Résumé']], rows, ...others].map((data, i) => ({ sheet: `F${i}`, data })) : rows);
/** Le même export, une cellule de sa dernière opération changée. */
function altered(sample, title, value) {
  const head = sample.rows.findIndex((r) => r.includes(title));
  const last = sample.rows.findLastIndex((r) => r[sample.rows[head].indexOf(title)]);
  return fileOf(sample, sample.rows.map((r, i) => (i === last ? r.with(sample.rows[head].indexOf(title), value) : r)));
}

describe.each(Object.entries(RELEVES))('%s', (organisme, sample) => {
  const format = formatFor(fileOf(sample, sample.rows));

  it('est reconnu et reconstitue versements, valeurs et détail', () => {
    expect(format.organisme).toBe(organisme);
    const r = format.load();
    expect(flowsOf(r)).toEqual(sample.flows);
    expect(r.values.map((v) => v.value)).toEqual(sample.values);
    expect(detailsOf(r)).toMatchObject(sample.details);
    if (sample.operations) expect(detailsOf(r).operations).toHaveLength(sample.operations);
  });
  it('refuse une opération inconnue et une autre monnaie', () => {
    const { type, currency } = format.columns;
    expect(() => lire(altered(sample, type, 'Autre'))).toThrow(/inconnu|non prise en charge/);
    if (currency) expect(() => lire(altered(sample, currency, 'USD'))).toThrow('devise');
  });
});

describe('import par périodes', () => {
  const [header, ...lines] = RELEVES.Swaper.rows;
  const next = [header, lines[3], ['2025-03-01', 'BUYBACK_PRINCIPAL', 200, 'L1'], ['2025-03-01', 'BUYBACK_INTEREST', 2, 'L1'], ['2025-03-02', 'WITHDRAWAL', -50]];
  const start = lire(RELEVES.Swaper.rows);

  it('complète sans compter deux fois le jour commun, et sans doublon', () => {
    const r = lire(next, detailsOf(start).operations);
    expect(detailsOf(r)).toMatchObject({ lent: 0, cash: 456, interest: 6, capital: 300, closedLoans: 1 });
    const once = merge(merge(emptyState(), start, 'Crowdlending').state, r, 'Crowdlending');
    expect(flowsOf(once.state)).toEqual([['versement', 200], ['versement', 300], ['retrait', 50]]);
    expect(once.state.values.at(-1).value).toBe(456);
    expect(merge(once.state, r, 'Crowdlending')).toMatchObject({ added: 0, updated: 0 });
  });
  it('refuse un historique troué', () => {
    expect(() => lire(next)).toThrow('incomplet');
    expect(() => lire([header, ['2025-04-01', 'REPAYMENT_INTEREST', 1, 'L1']], detailsOf(start).operations)).toThrow('période');
    expect(() => lire([header, lines[0], ['2025-01-02', 'INVESTMENT', -900, 'L1']])).toThrow('incomplet'); // solde négatif
    expect(() => lire([...RELEVES.Hive5.rows, [day('03-01'), 9, 'Repayment', 99, 5, EUR]])).toThrow('incomplet');
  });
  it('avec de simples totaux, ne compte les prêts que si leurs achats sont dans le fichier', () => {
    const [head, ...all] = RELEVES.Lendermarket.rows;
    const reward = ['2025-01-15', '', 'X', 'Campaign rewards and Bonuses', '1.00'];
    const known = detailsOf(lire([head, ...all.slice(0, 4), reward])).operations;
    const r = lire([head, reward, ...all.slice(4)], known);
    expect([r.values.at(-1).value, detailsOf(r).openLoans]).toEqual([1012.5, undefined]);
  });
});

describe('particularités', () => {
  it('Swaper : ignore la répétition du fichier entier, et explique le mauvais export', () => {
    const [header, ...lines] = RELEVES.Swaper.rows;
    expect(detailsOf(lire([header, ...lines, ...lines])).cash).toBe(304);
    expect(refusal([['Loan number', 'Loan progress status', 'Own amount']])).toContain('Account statement');
    expect(refusal([['Autre']])).toBeNull();
  });
  it('Debitum et Bondora : refusent des lignes qui se contredisent', () => {
    expect(() => lire(altered(RELEVES.Debitum, 'Total Turnover', 5))).not.toThrow(); // la ligne de total ne compte pas
    expect(() => lire(fileOf({ workbook: true }, [RELEVES.Debitum.rows[0], ['2025-01-01', 'a', 'REPAYMENT', 5, 1]]))).toThrow('détail');
    expect(() => lire(altered(RELEVES.Bondora, 'Solde', 999))).toThrow('incohérent');
  });
  it('Maclear : remplace ce qui venait de l’ancien résumé, même daté plus tard', () => {
    const id = 'Maclear|Maclear';
    const old = { values: [{ id, organisme: 'Maclear', name: 'Maclear', date: '2026-01-01', value: 5 }],
      flows: [{ id, organisme: 'Maclear', name: 'Maclear', date: '2026-01-01', kind: 'versement', amount: 4 }],
      details: { [id]: { date: '2026-01-01', operations: [['2026-01-01', 'S', '2025-01-01', 500]] } } };
    const before = merge(emptyState(), old, 'Crowdlending').state;
    const { state } = merge(before, lire(RELEVES.Maclear.rows, detailsOf(old).operations), 'Crowdlending');
    expect(state.values.map((v) => v.date)).not.toContain('2026-01-01');
    expect(state.flows.map((f) => f.amount)).toEqual([1000, 100]);
    expect(isValidState(state)).toBe(true);
    expect(refusal([['Summary transaction'], ['Opening balance (01.01.2025)', '0']])).toContain('transactions');
  });
  it('des titres courants ne suffisent pas à reconnaître un organisme', () => {
    for (const rows of [[['Transaction type', 'Date', 'Amount'], ['Achat', '2025-01-01', '1']], [['Date', 'Details', 'Amount', 'Currency'], ['01.01.2025', 'Deposit', '1', EUR]],
      RELEVES.Nectaro.rows]) expect(() => lire(rows)).toThrow('0 formats');
  });
});

describe('La Première Brique', () => {
  // Une note précède les titres, comme dans l'export.
  const sheets = [
    { sheet: 'Mes prêts', data: [['Note'], ['Date de collecte (JJ/MM/AAAA)', 'Nom du projet', 'Statut', 'Montant investi (€)', 'Date de signature (JJ/MM/AAAA)'],
      ['01/01/2025', 'Projet A', 'Remboursée', 1000, '02/01/2025'], ['01/02/2025', 'Projet B', 'Finalisée', 500, null]] },
    { sheet: 'Mes revenus', data: [['Projet', 'Statut', 'Montant à payer (€)', 'Part du capital (€)', 'Date de paiement (JJ/MM/AAAA)'],
      ['Projet A', 'Payée', 1100, 1000, '01/06/2025'], ['Projet B', 'Payée', 5, 0, '01/06/2025'], ['Projet B', 'Programmée', 0, 0, null]] },
  ];
  it('suit l’argent placé et ce que les projets rendent', () => {
    const r = lire(sheets);
    expect(r.values.map((v) => [v.date, v.value])).toEqual([['2025-01-02', 1000], ['2025-02-01', 1500], ['2025-06-01', 500]]);
    expect(flowsOf(r)).toEqual([['versement', 1000], ['versement', 500], ['retrait', 1000], ['revenu', 100], ['revenu', 5]]);
    expect(analyseAll(merge(emptyState(), r, 'Crowdfunding').state)[0]).toMatchObject({ gain: 105, invested: 500 });
  });
});

describe('BoursoBank', () => {
  const header = ['Date Opération', 'Date Valeur', 'Libellé', 'Solde', 'Numéro Compte', 'Libellé Compte', 'Solde'];
  const line = (booked, value, label, amount, balance) => [booked, value, label, amount, '000', 'Livret A (test)', balance];
  const opened = line('2024-01-02', '2024-01-02', 'VIR Virement interne', '1 000,00', 1000);
  // Le solde de la ligne d'intérêts ne les compte pas encore : sa date de valeur précède son enregistrement.
  const interest = line('2025-01-02', '2024-12-31', '*INTER.BRUTS 31/12/24', '30,00', 1000);
  const out = line('2025-03-01', '2025-03-01', 'VIR Virement depuis LIVRET A', '-30,00', 1000);
  const file = [header, out, interest, opened];

  it('livret : reconstitue le solde, et sépare les intérêts des versements', () => {
    const r = lire(file);
    expect(r.values.map((v) => [v.name, v.date, v.value])).toEqual([
      ['Livret A (test)', '2024-01-02', 1000], ['Livret A (test)', '2024-12-31', 1030], ['Livret A (test)', '2025-03-01', 1000]]);
    expect(flowsOf(r)).toEqual([['versement', 1000], ['retrait', 30]]);
    expect(detailsOf(r)).toMatchObject({ interest: 30 });
    // Une opération en cours d'année ne reste pas un relevé après l'import suivant.
    const later = [header, line('2025-04-01', '2025-04-01', 'VIR', '5,00', 1000), ...file.slice(1)];
    const { state } = merge(merge(emptyState(), r, 'Livrets').state, lire(later), 'Livrets');
    expect(state.values.map((v) => v.date)).toEqual(['2024-01-02', '2024-12-31', '2025-04-01']);
  });
  it('livret imposable, titres absents ou abîmés : l’impôt retenu n’est pas un retrait', () => {
    const op = (booked, value, label, amount, balance) => [booked, value, label, label, 'c', 'p', amount, null, '000', 'Livret Bourso+ (test)', balance, 'Non'];
    const lines = [op('2026-01-02', '2025-12-31', 'PRELEVEMENT SOCIAUX', -3, 1000), op('2026-01-02', '2025-12-31', '**PRELEVEMENTS FISCAUX', -2, 1000),
      op('2026-01-02', '2025-12-31', '*INTER.BRUTS 31/12/25', 20, 1000), op('2025-01-02', '2025-01-02', 'VIR CREATION COMPTE', 1000, 1000)];
    const r = lire(lines);
    const titles = ['+', 'Date Valeur', 'Libellé', 'Libellé Suggéré', 'Catégorie', 'Catégorie Parente', 'Solde', 'Commentaire', 'Numéro Compte', 'Libellé Compte', 'Solde', 'Pointage'];
    expect(lire([titles, ...lines])).toEqual(r);
    expect([flowsOf(r), r.values.at(-1).value]).toEqual([[['versement', 1000]], 1015]);
    expect(detailsOf(r)).toMatchObject({ interest: 20, tax: 5 });
    expect(knownTaxes({ organisme: 'BoursoBank', name: 'Livret Bourso+ (test)' })).toBe('net');
  });
  it('livret : se complète par périodes, mais refuse un premier import tronqué', () => {
    expect(() => lire([header, out, interest])).toThrow('incomplet');
    expect(lire([header, out, interest], detailsOf(lire([header, interest, opened])).operations).values.at(-1).value).toBe(1000);
  });
  it('PER : ne compte que les versements validés, et prend la valeur à la date du nom de fichier', () => {
    const op = (date, nature, amount, status = 'Validé') => [date, nature, 'C1', status, amount];
    const operations = [['Date', 'Nature', 'Compartiment', 'Statut', 'Montant'],
      op('2025-01-10', 'Versement initial', '1 000,00 €'), op('2025-02-01', 'Frais de gestion', '-2,00 €'),
      op('2025-04-01', 'Versement', '500,00 €', 'En cours'), op('2025-05-01', 'Frais de gestion', null)];
    const positions = [['valeur', 'quantité', 'Prix revient', 'Cours', '+/- latentes', '+/- %', 'Montant'],
      ['Fonds A', '1', '1', '1', '0', '0%', '600.10'], ['Fonds B', '1', '1', '1', '0', '0%', '450.20']];
    const value = lire(positions, undefined, 'export-positions-per-15-06-2025_10-00-00.csv');
    expect(value.values.map((v) => [v.date, v.value])).toEqual([['2025-06-15', 1050.3]]);
    const { state } = merge(merge(emptyState(), lire(operations), 'Autre').state, value, 'Autre');
    expect(analyseAll(state)[0]).toMatchObject({ invested: 1000, complete: true });
    expect(() => lire(positions, undefined, 'positions.csv')).toThrow('date');
    expect(lire(positions, undefined, 'positions.csv', '2025-06-20').values[0].date).toBe('2025-06-20');
    expect(() => lire([...operations, op('2025-01-01', 'Rachat', '-1 €')])).toThrow('inconnu');
  });
  it('assurance vie : distincte du PER, datée par ses positions, et ne compte que les versements', () => {
    const op = (date, nature, amount) => [date, nature, amount, 'Validée', null];
    const operations = [['Date', 'Nature', 'Montant', 'Statut', 'Document'], op('2025-04-01', 'Distribution de dividendes', '0,06 €'),
      op('2025-03-21', 'Frais de gestion', '-2,00 €'), op('2025-03-10', 'Versement programmé', '50,00 €'), op('2025-02-05', 'Nouvelle allocation de profil', null),
      op('2025-01-10', 'Versement', '300,00 €')];
    const positions = [['valeur', 'Date de valeur', 'quantité', 'Prix revient', 'Cours', 'Montant', '+/- latentes', '+/- %'],
      ['Fonds A', '2025-06-13', '1', '1', '1', '200.10', '+1', '0%'], ['Fonds B', '2025-06-12', '1', '1', '1', '160.00', '+1', '0%']];
    const { state } = merge(merge(emptyState(), lire(operations), 'Autre').state, lire(positions), 'Autre');
    expect(state.values.map((v) => [v.id, v.date, v.value])).toEqual([['BoursoBank|Assurance vie', '2025-06-13', 360.1]]);
    expect(analyseAll(state)[0]).toMatchObject({ invested: 350, complete: true });
    expect(knownTaxes({ organisme: 'BoursoBank', name: 'Assurance vie' })).toBe('brut');
  });
});
