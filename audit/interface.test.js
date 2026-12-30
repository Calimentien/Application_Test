// Audit ergonomie et accessibilité de l'application servie, dans un vrai navigateur : npm run audit
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { setPassword } from '../server/auth.js';
import { createStorage } from '../server/storage.js';
import { readBienPreter } from '../src/formats/bienpreter.js';
import { readPerOperations, readPerPositions } from '../src/formats/per.js';
import { readLivret } from '../src/formats/livret.js';
import { workbook } from './xlsx.js';
import { demoData } from '../src/demo.js';
import { emptyState, merge, setLoan } from '../src/store.js';
import { readPeerBerry, readSwaper } from '../src/formats/releve.js';

const WIDTHS = [1280, 1100, 960, 900, 390, 320];
const PAGES = ['/#/accueil', '/#/synthese', '/#/comparaison', '/#/placements', '/#/prets', '/#/prets/Pr%C3%AAt%20d%E2%80%99exemple', '/#/banque/Banque%20d%E2%80%99exemple%20au%20nom%20assez%20long', '/#/banque/Banque%20non%20pr%C3%A9cis%C3%A9e',
  '/#/organisme/Exemple%20Vie',
  '/#/organisme/Bienpr%C3%AAter', '/#/organisme/Swaper', '/#/organisme/PeerBerry', '/#/organisme/BoursoBank',
  '/#/placement/BoursoBank%7CLivret%20A%20au%20nom%20assez%20long',
  '/#/import', '/#/donnees', '/#/notifications', '/admin', '/activites', '/compte'];
const password = 'mot-de-passe-d-audit';

/** Données fictives : la démonstration et un compte de prêts aux chiffres inventés. */
function fakeState() {
  const header = ['Opération', 'N°Contrat', 'Projet', 'Entreprise', 'Date', 'Montant', 'Remarques',
    'Capital remboursé', 'Intérêts remboursés', 'Prélèvements fiscaux et sociaux', 'Montant net'];
  const op = (type, date, amount, contract, capital, interest, tax) => [type, contract, null, null, date, amount, null, capital, interest, tax];
  const loans = readBienPreter([header,
    op('Dépôt de fonds', '01/01/2025', 5000),
    op('Intention de prêt acceptée', '02/01/2025', -3000, 'C1'),
    op('Remboursement mensuel', '01/06/2025', 1100, 'C1', 1000, 143, 43),
  ]);
  const swaper = readSwaper([['Booking date', 'Transaction type', 'Amount', 'Loan number', 'Loan originator'],
    ['2025-01-01', 'FUNDING', 2000], ['2025-01-02', 'INVESTMENT', -1500, 'L1'],
    ['2025-07-01', 'REPAYMENT_PRINCIPAL', 500, 'L1'], ['2025-07-01', 'REPAYMENT_INTEREST', 60, 'L1'],
  ]);
  const peerberry = readPeerBerry([['ID', 'Date', 'Type', 'Amount', 'Currency', 'Loan ID', 'Country', 'Loan Status'],
    [1, '2025-01-01', 'DEPOSIT', '3000', 'EUR', 0, null, null], [2, '2025-01-05', 'INVESTMENT', '-2500', 'EUR', 7, 'X', 'CURRENT'],
    [3, '2025-08-01', 'REPAYMENT_INTEREST', '90', 'EUR', 7, 'X', 'CURRENT'],
  ]);
  const livret = readLivret([['Date Opération', 'Date Valeur', 'Libellé', 'Solde', 'Numéro Compte', 'Libellé Compte', 'Solde'],
    ['2024-01-02', '2024-01-02', 'VIR Virement interne', 1000, '000', 'Livret A au nom assez long', 1000],
    ['2025-01-02', '2024-12-31', '*INTER.BRUTS 31/12/24', 30, '000', 'Livret A au nom assez long', 1000],
  ]);
  const perFlows = readPerOperations([['Date', 'Nature', 'Compartiment', 'Statut', 'Montant'], ['2024-02-01', 'Versement', 'C1', 'Validé', '2000']]);
  const perValue = readPerPositions([['valeur', 'quantité', 'Prix revient', 'Cours', '+/- latentes', 'Montant'], ['Fonds', 1, 1, 1, 0, 2100]], undefined, 'per-01-02-2025.csv');
  const demo = demoData();
  let state = merge(merge(emptyState(), demo, 'Autre').state, loans, 'Crowdlending').state;
  state = merge(merge(state, swaper, 'Crowdlending').state, peerberry, 'Crowdlending').state;
  state = merge(state, livret, 'Livrets').state;
  state = merge(merge(state, perFlows, 'Assurance-vie / PER').state, perValue, 'Assurance-vie / PER').state;
  for (const [id, category] of Object.entries(demo.categories)) state.placements[id].category = category;
  // Prêt inventé, assez long pour remplir la page.
  const schedule = Array.from({ length: 240 }, (_, i) => [new Date(Date.UTC(2020, i, 5)).toISOString().slice(0, 10), 1070, 1000, 50, 20, 240000 - 1000 * (i + 1)]);
  // Sites inventés : la flèche des listes et le lien des pages sont ainsi contrôlés.
  state.links = { Swaper: 'https://www.example.com/', 'Banque d’exemple au nom assez long': 'https://www.example.org/' };
  return setLoan(setLoan(state, 'Prêt d’exemple', schedule, 'Banque d’exemple au nom assez long'), 'Second prêt au nom assez long', schedule.slice(0, 120));
}

/** Exécuté dans la page. Renvoie la liste des défauts visibles. */
function inspect() {
  const rgb = (c) => c.match(/[\d.]+/g).map(Number);
  const light = (c) => rgb(c).slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const background = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor;
      if ((rgb(c)[3] ?? 1) > 0.5) return c;
    }
    return 'rgb(255, 255, 255)';
  };
  const name = (e) => `<${e.tagName.toLowerCase()} ${e.id || e.getAttribute('class') || e.getAttribute('name') || ''}> « ${e.textContent.trim().slice(0, 30)} »`;
  const visible = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility());
  const defects = [];
  const extra = document.documentElement.scrollWidth - window.innerWidth;
  if (extra > 0) defects.push(`la page déborde de ${extra} px`);
  if (document.querySelectorAll('h1').length !== 1) defects.push('il faut un titre principal, et un seul');

  for (const e of visible) {
    const style = getComputedStyle(e);
    if (e.matches('.table-wrap') && !e.closest('details:not(.part), dialog, #page-import') && e.querySelector('table.cards') && e.scrollWidth > e.clientWidth) {
      defects.push(`tableau coupé de ${e.scrollWidth - e.clientWidth} px`);
    }
    if (e.matches('input:not([type=hidden]):not([type=file]), select, textarea') && !e.labels.length && !e.getAttribute('aria-label')) {
      defects.push(`champ sans étiquette : ${name(e)}`);
    }
    if (e.matches('button, a[href]') && !e.textContent.trim() && !e.getAttribute('aria-label')) defects.push(`commande sans nom : ${name(e)}`);
    if (e.matches('svg[role=img]') && !e.getAttribute('aria-label')) defects.push('graphique sans description');
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && !e.matches('option')) {
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
      const contrast = ratio(e.closest('svg') ? style.fill : style.color, background(e));
      if (contrast < (large ? 3 : 4.5)) defects.push(`contraste ${contrast.toFixed(2)} : ${name(e)}`);
    }
    // Un champ doit se distinguer du fond, par sa bordure ou sa couleur.
    if (e.matches('main input:not([type=checkbox]):not([type=file]), main select')) {
      const around = background(e.parentElement);
      const border = parseFloat(style.borderTopWidth) ? ratio(style.borderTopColor, around) : 1;
      if (Math.max(border, ratio(background(e), around)) < 3) defects.push(`champ peu visible (${border.toFixed(2)}) : ${name(e)}`);
    }
  }
  return [...new Set(defects)];
}

let dir;
let server;
let browser;
let url;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'audit-'));
  await setPassword(dir, 'audit', password);
  await createStorage(dir).save(fakeState());
  server = createApp({ dataDir: dir, distDir: fileURLToPath(new URL('../dist', import.meta.url)), secureCookie: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
}, 60000);

afterAll(async () => {
  await browser?.close();
  server?.close();
  // Le serveur peut finir d'écrire les fichiers du dernier import : on réessaie.
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

async function open(colorScheme) {
  const page = await browser.newPage({ colorScheme });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${url}/login`);
  return { page, errors };
}

async function signIn(page) {
  await page.fill('input[name=user]', 'audit');
  await page.fill('input[name=password]', password);
  await page.press('input[name=password]', 'Enter');
  await page.locator('#who:not(:empty)').waitFor({ state: 'attached' });
}

async function show(page, path) {
  await page.goto(url + path);
  if (path.includes('#')) await page.locator('#who:not(:empty)').waitFor({ state: 'attached' });
}

describe.each(['light', 'dark'])('thème %s', (scheme) => {
  it('écran de connexion, puis toutes les pages à chaque largeur', async () => {
    const { page, errors } = await open(scheme);
    const found = [];
    const check = async (where) => found.push(...(await page.evaluate(inspect)).map((d) => `${where} : ${d}`));
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await check(`/login à ${width} px`);
    }
    expect(await page.locator('main .version').innerText()).toMatch(/^\d{4}\.\d{2}\.\d{2}_\d{2}h\d{2}$/);
    await signIn(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await show(page, path);
        await check(`${path} à ${width} px`);
        // Les polices diffèrent d'un appareil à l'autre : sur le plus petit écran, on élargit le texte.
        if (width === Math.min(...WIDTHS)) {
          await page.addStyleTag({ content: 'body, body * { letter-spacing: .06em !important }' });
          await check(`${path} à ${width} px, police large`);
        }
      }
    }
    expect([...found, ...errors]).toEqual([]);
  }, 120000);
});

describe('usages', () => {
  it('sur téléphone, le menu permet de chercher et de se déconnecter', async () => {
    const { page, errors } = await open('light');
    await page.setViewportSize({ width: 390, height: 800 });
    await signIn(page);
    await page.click('#menu');
    await page.fill('#sidebar input[type=search]', 'Vie');
    await page.press('#sidebar input[type=search]', 'Enter');
    await expect.poll(() => page.locator('#rows tr.in-group').count()).toBe(1);
    await page.click('#menu');
    await page.click('[data-logout]');
    await page.waitForURL('**/login');
    expect(errors).toEqual([]);
  }, 60000);

  it('au clavier, le focus reste visible et les chiffres des courbes sont accessibles', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)).not.toBe('none');
    }
    await show(page, '/#/comparaison');
    await page.locator('.figures summary').first().press('Enter');
    await expect.poll(() => page.locator('.figures tbody tr').count()).toBeGreaterThan(1);
    expect(errors).toEqual([]);
  }, 60000);

  it('la cloche liste les données de plus de trois mois, sur téléphone aussi', async () => {
    const { page, errors } = await open('light');
    await page.setViewportSize({ width: 320, height: 800 });
    await signIn(page);
    for (const path of ['/#/accueil', '/compte']) {
      await show(page, path);
      await page.click('.alerts summary');
      await page.locator('.alerts .panel').waitFor();
      expect(await page.locator('.alerts .panel li').count()).toBeGreaterThan(0);
      expect(await page.evaluate(inspect)).toEqual([]);
      await page.click('.alerts summary');
    }
    await show(page, '/#/accueil');
    await page.click('.alerts summary');
    await page.press('body', 'Escape');
    await expect.poll(() => page.locator('.alerts .panel').isVisible()).toBe(false);
    await page.click('.alerts summary');
    await page.locator('.alerts li a', { hasText: 'Bienprêter' }).click();
    await expect.poll(() => page.locator('h1').innerText()).toBe('Bienprêter');
    expect(await page.locator('.alerts .panel').isVisible()).toBe(false);
    expect(errors).toEqual([]);
  }, 60000);

  it('le délai d’un type de placement se règle et agit sur la cloche', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/notifications');
    const count = () => page.locator('.alerts li').count();
    const before = await count();
    const livrets = page.locator('select[data-type="Livrets"]');
    expect(await livrets.inputValue()).toBe('3');
    expect(await livrets.locator('option').count()).toBe(18);
    await livrets.selectOption('18');
    await expect.poll(() => page.locator('.alerts li', { hasText: '(Livrets)' }).count()).toBe(1);
    await expect.poll(() => page.locator('.alerts li', { hasText: 'plus de 18 mois' }).count()).toBe(1);
    await page.reload();
    await expect.poll(() => livrets.inputValue()).toBe('18');
    await livrets.selectOption('3');
    await expect.poll(count).toBe(before);
    expect(errors).toEqual([]);
  }, 60000);

  it('une ampoule indique sur la liste si chaque placement est à jour', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/placements');
    const row = page.locator('#rows tr.in-group', { hasText: 'Swaper' });
    expect(await row.locator('.bulb').getAttribute('aria-label')).toBe('Données à mettre à jour');
    await page.fill('#f-text', 'Swaper');
    expect(await row.locator('.bulb.neg').count()).toBe(1);
    expect(errors).toEqual([]);
  }, 60000);

  it('les prêts sont rangés par banque, dans le menu et dans la liste', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/prets');
    const loan = page.locator('#loan-rows tr.in-bank', { hasText: 'Second prêt' });
    const bank = page.locator('#loan-rows button.toggle', { hasText: 'Banque non précisée' });
    expect(await loan.locator('.bulb.pos').count()).toBe(1);
    expect(await page.locator('#loan-rows .bulb.neg').count()).toBe(0);
    await bank.click();
    await expect.poll(() => loan.isVisible()).toBe(false);
    await page.fill('#p-text', 'Second');
    expect(await loan.isVisible()).toBe(false);
    await bank.click();
    await expect.poll(() => loan.isVisible()).toBe(true);
    await page.locator('#sidebar a', { hasText: 'Banque non précisée (1)' }).click();
    await expect.poll(() => page.locator('h1').innerText()).toBe('Banque non précisée');
    await page.locator('#view a', { hasText: 'Second prêt' }).click();
    await expect.poll(() => page.locator('#crumbs').innerText()).toContain('Banque non précisée / Second prêt');
    expect(await page.locator('#sidebar a[aria-current=page]').innerText()).toBe('Banque non précisée (1)');
    expect(errors).toEqual([]);
  }, 60000);

  it('la synthèse range les organismes, trie le rendement par mois et choisit les courbes', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/synthese');
    const names = () => page.locator('#month-table tbody td:first-child').allInnerTexts();
    const alphabetical = [...await names()].sort((a, b) => a.localeCompare(b, 'fr'));
    expect(await names()).toEqual(alphabetical);
    const groups = await page.locator('tr[data-group]').evaluateAll((rows) => Object.values(rows.reduce((all, row) => {
      (all[row.dataset.group] ??= []).push(row.cells[0].innerText.trim());
      return all;
    }, {})));
    for (const group of groups) expect(group).toEqual([...group].sort((a, b) => a.localeCompare(b, 'fr')));
    await page.locator('#month-table button', { hasText: 'Organisme' }).press('Enter');
    expect(await names()).toEqual([...alphabetical].reverse());
    expect(await page.evaluate(() => document.activeElement.textContent)).toContain('Organisme');
    await page.locator('#month-table button', { hasText: 'Dernier mois' }).click();
    expect(await page.locator('#month-table th[aria-sort=descending]').innerText()).toContain('Dernier mois');
    const boxes = page.locator('#month-choice input');
    const curves = () => page.locator('#month-chart polyline').count();
    const drawn = await curves();
    expect(await boxes.count()).toBeGreaterThan(1);
    await page.locator('#month-choice input:checked').first().click();
    await expect.poll(curves).toBe(drawn - 1);
    expect(await page.evaluate(inspect)).toEqual([]);
    expect(errors).toEqual([]);
  }, 60000);

  it('la synthèse répartit placements et prêts, avec le détail au clic', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/synthese');
    const card = page.locator('#donut-placements');
    const parts = await card.locator('.donut path').count();
    expect(parts).toBeGreaterThan(1);
    await card.locator('li button', { hasText: 'Crowdlending' }).press('Enter');
    await expect.poll(() => card.locator('.crumb').innerText()).toContain('Crowdlending');
    expect(await card.locator('li', { hasText: 'Swaper' }).count()).toBe(1);
    expect(await page.evaluate(() => document.activeElement.textContent)).toBe('← Tout');
    expect(await page.evaluate(inspect)).toEqual([]);
    await card.locator('[data-back]').click();
    await expect.poll(() => card.locator('.donut path').count()).toBe(parts);
    await card.getByRole('button', { name: 'Par organisme' }).click();
    expect(await card.locator('li').count()).toBe(8); // les plus petits organismes forment « Autres »
    await card.locator('li button', { hasText: 'Autres' }).click();
    await expect.poll(() => card.locator('.crumb').innerText()).toContain('Autres');
    expect(await card.locator('li').count()).toBeGreaterThan(1);
    const loans = page.locator('#donut-prets');
    await loans.getByRole('button', { name: 'Mensualités' }).click();
    await loans.locator('li button', { hasText: 'Banque non précisée' }).click();
    await expect.poll(() => loans.locator('li', { hasText: 'Second prêt' }).count()).toBe(1);
    expect(errors).toEqual([]);
  }, 60000);

  it('un livret se rattache à une banque : le menu et la liste suivent', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    const id = 'BoursoBank%7CLivret%20A%20au%20nom%20assez%20long';
    await show(page, `/#/placement/${id}`);
    const field = page.getByLabel('Organisme bancaire');
    expect(await field.inputValue()).toBe('BoursoBank');
    await field.fill('Banque de test');
    await field.press('Tab');
    await expect.poll(() => page.locator('#sidebar a', { hasText: 'Banque de test (1)' }).count()).toBe(1);
    await expect.poll(() => page.locator('#crumbs').innerText()).toContain('Banque de test');
    await page.reload();
    await expect.poll(() => field.inputValue()).toBe('Banque de test');
    await field.fill('');
    await field.press('Tab');
    await expect.poll(() => field.inputValue()).toBe('BoursoBank');
    await expect.poll(() => page.locator('#sidebar a', { hasText: 'Banque de test' }).count()).toBe(0);
    expect(errors).toEqual([]);
  }, 60000);

  it('un placement et un prêt se renomment par le clic droit', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/placements');
    const name = 'Livret A au nom assez long';
    await page.locator('#view a', { hasText: name }).click({ button: 'right' });
    expect(await page.evaluate(inspect)).toEqual([]);
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', 'Épargne de précaution');
    expect(await page.evaluate(inspect)).toEqual([]);
    await page.press('#libelle', 'Enter');
    const link = page.locator('#view a', { hasText: 'Épargne de précaution' });
    await expect.poll(() => link.count()).toBe(1);
    await link.click();
    await expect.poll(() => page.locator('h1').innerText()).toBe('Épargne de précaution');
    expect(await page.locator('#view').innerText()).toContain(`Nom dans les fichiers : ${name}`);
    await page.locator('#title').click({ button: 'right' });
    await page.keyboard.press('Escape');
    expect(await page.getByRole('menuitem').count()).toBe(0);
    await page.locator('#title').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', '');
    await page.press('#libelle', 'Enter');
    await expect.poll(() => page.locator('h1').innerText()).toBe(name);

    // Bienprêter n'est qu'un compte : le renommer change le titre, le menu et les cartes.
    await show(page, '/#/organisme/Bienpr%C3%AAter');
    await page.locator('#title').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', 'Participatif');
    await page.press('#libelle', 'Enter');
    await expect.poll(() => page.locator('h1').innerText()).toBe('Participatif');
    expect(await page.locator('#sidebar a', { hasText: 'Participatif (1)' }).count()).toBe(1);
    await show(page, '/#/accueil');
    expect(await page.locator('#view a.project', { hasText: 'Participatif' }).count()).toBe(1);
    await page.locator('#sidebar a', { hasText: 'Participatif (1)' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', '');
    await page.press('#libelle', 'Enter');
    await expect.poll(() => page.locator('#sidebar a', { hasText: 'Bienprêter (1)' }).count()).toBe(1);

    await show(page, '/#/prets');
    await page.locator('#view a', { hasText: 'Second prêt' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', 'Prêt d’exemple');
    await page.press('#libelle', 'Enter');
    await expect.poll(() => page.locator('#error').innerText()).toBe('Ce nom est déjà utilisé.');
    await page.fill('#libelle', 'Maison');
    await page.press('#libelle', 'Enter');
    await page.locator('#view a', { hasText: 'Maison' }).click();
    await expect.poll(() => page.locator('h1').innerText()).toBe('Maison');
    await page.locator('#title').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Renommer' }).click();
    await page.fill('#libelle', '');
    await page.press('#libelle', 'Enter');
    await expect.poll(() => page.locator('h1').innerText()).toBe('Second prêt au nom assez long');
    expect(errors).toEqual([]);
  }, 60000);

  it('le site d’un organisme se saisit une fois et s’ouvre dans une autre fenêtre', async () => {
    const { page, errors } = await open('light');
    await page.context().route('https://www.example.net/**', (route) => route.fulfill({ contentType: 'text/html', body: '<title>Organisme</title>' }));
    await signIn(page);
    await show(page, '/#/organisme/PeerBerry');
    await page.locator('#title').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Ajouter le site web' }).click();
    await page.fill('#site', 'http://www.example.net');
    await page.press('#site', 'Enter');
    await expect.poll(() => page.locator('#error').innerText()).toContain('https://');
    await page.fill('#site', 'www.example.net/connexion');
    await page.press('#site', 'Enter');
    const link = page.getByRole('link', { name: 'Ouvrir le site de PeerBerry ↗' });
    const [popup] = await Promise.all([page.waitForEvent('popup'), link.click()]);
    await popup.waitForLoadState();
    expect(popup.url()).toBe('https://www.example.net/connexion');
    expect(await popup.evaluate(() => window.opener)).toBeNull();
    await popup.close();
    await page.reload();
    await show(page, '/#/placements');
    expect(await page.getByRole('link', { name: 'Ouvrir le site de PeerBerry (nouvelle fenêtre)' }).count()).toBe(1);
    await page.locator('#sidebar a', { hasText: 'PeerBerry (1)' }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Modifier le site web' }).click();
    await page.fill('#site', '');
    await page.press('#site', 'Enter');
    await expect.poll(() => page.locator('#view a.site-icon[aria-label*="PeerBerry"]').count()).toBe(0);
    // Sur la page d'une banque, le clic droit sur le titre saisit son site ; aucun bouton ne le double.
    await show(page, '/#/banque/Banque%20de%20test');
    await page.locator('#title').click({ button: 'right' });
    expect(await page.getByRole('menuitem').allInnerTexts()).toEqual(['Ajouter le site web']);
    await page.keyboard.press('Escape');
    expect(await page.locator('#view button', { hasText: /Renommer|site web/ }).count()).toBe(0);
    expect(errors).toEqual([]);
  }, 60000);

  it('l’accueil présente les placements puis les prêts', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/accueil');
    expect(await page.locator('#view').innerText()).not.toContain('Bonjour');
    expect(await page.locator('#view .part > summary h2').allInnerTexts()).toEqual(['Mes placements', 'Mes prêts', 'Activités']);
    expect(await page.locator('#view .part h3').allInnerTexts()).toEqual(['Synthèse des placements', 'Liste des placements',
      'Synthèse des prêts', 'Liste des prêts', 'À faire', 'Activités récentes']);
    await page.locator('#view a.project', { hasText: 'Banque non précisée' }).click();
    await expect.poll(() => page.locator('h1').innerText()).toBe('Banque non précisée');
    expect(errors).toEqual([]);
  }, 60000);

  it('les placements sont rangés par organisme, comme les prêts par banque', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/placements');
    expect(await page.locator('#sidebar a', { hasText: 'BoursoBank (2)' }).count()).toBe(1);
    const line = page.locator('#rows tr.in-group', { hasText: 'Livret A au nom' });
    const group = page.locator('#rows button.toggle', { hasText: 'BoursoBank (2)' });
    await group.click();
    await expect.poll(() => line.isVisible()).toBe(false);
    await page.fill('#f-text', 'Livret');
    await expect.poll(() => line.isVisible()).toBe(true);
    await page.fill('#f-text', '');
    await group.click();
    await expect.poll(() => line.isVisible()).toBe(true);
    await page.locator('#sidebar a', { hasText: 'BoursoBank (2)' }).click();
    await expect.poll(() => page.locator('#view .setting').count()).toBe(0);
    await page.locator('#view a', { hasText: 'Livret A au nom' }).click();
    await expect.poll(() => page.locator('#crumbs').innerText()).toContain('Placements / BoursoBank / Livret A');
    expect(await page.locator('#view .setting').count()).toBe(1);
    expect(await page.locator('#sidebar a[aria-current=page]').innerText()).toBe('BoursoBank (2)');
    expect(errors).toEqual([]);
  }, 60000);

  it('la date et l’heure sont au milieu du bandeau, et avancent chaque minute', async () => {
    const { page, errors } = await open('light');
    await page.clock.install({ time: new Date('2026-05-04T10:15:30') });
    await page.setViewportSize({ width: 1440, height: 800 });
    await signIn(page);
    for (const path of ['/#/accueil', '/compte']) {
      await show(page, path);
      const clock = page.locator('#clock');
      await expect.poll(() => clock.innerText()).toContain('10:1');
      expect(await clock.innerText()).toContain('2026');
      expect(await clock.evaluate((e) => getComputedStyle(e).fontStyle)).toBe('italic');
      const [box, bar] = [await clock.boundingBox(), await page.locator('.topbar').boundingBox()];
      expect(Math.abs(box.x + box.width / 2 - (bar.x + bar.width / 2))).toBeLessThan(2);
      expect(Math.abs(box.y + box.height / 2 - (bar.y + bar.height / 2))).toBeLessThan(2);
      const before = await clock.innerText();
      await page.clock.fastForward(60000);
      await expect.poll(() => clock.innerText()).not.toBe(before);
    }
    // Plus la fenêtre est étroite, plus la date se fait petite, sans jamais recouvrir une commande.
    await show(page, '/#/accueil');
    for (const width of [1280, 1100, 900, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(100);
      await page.clock.runFor(100);
      expect(await page.evaluate(() => {
        const clock = document.getElementById('clock').getBoundingClientRect();
        return [...document.querySelectorAll('.topbar button, .topbar input, .topbar label, .topbar a, .topbar summary')]
          .filter((e) => { const r = e.getBoundingClientRect(); return e.checkVisibility() && r.width && clock.width && r.left < clock.right && r.right > clock.left; })
          .map((e) => `${window.innerWidth} px : ${e.tagName} ${e.textContent.trim().slice(0, 20)} (date « ${document.getElementById('clock').textContent} » ${Math.round(clock.left)}-${Math.round(clock.right)})`);
      })).toEqual([]);
    }
    expect(errors).toEqual([]);
  }, 60000);

  it('le PER n’est importé qu’avec ses deux fichiers', async () => {
    const { page, errors } = await open('light');
    await signIn(page);
    await show(page, '/#/import');
    const file = (name, rows) => ({ name, mimeType: 'application/octet-stream', buffer: workbook(rows) });
    const operationRows = [['Date', 'Nature', 'Compartiment', 'Statut', 'Montant'], ['2025-01-10', 'Versement', 'C1', 'Validé', '100']];
    const positionRows = [['valeur', 'quantité', 'Prix revient', 'Cours', '+/- latentes', 'Montant'], ['Fonds', '1', '1', '1', '0', '110']];
    const operations = file('operations.xlsx', operationRows);
    const positions = file('per-01-03-2025.xlsx', positionRows);
    // Un CSV est refusé, qu'il arrive en premier ou avec l'autre fichier.
    const asCsv = { name: 'per-01-03-2025.csv', mimeType: 'text/csv', buffer: Buffer.from(positionRows.map((r) => r.join(';')).join('\n')) };
    for (const files of [asCsv, [operations, asCsv]]) {
      await show(page, '/#/accueil');
      await show(page, '/#/import');
      await page.setInputFiles('#file', files);
      await expect.poll(() => page.locator('#notice').innerText()).toContain('uniquement avec des fichiers Excel');
    }
    await page.setInputFiles('#file', positions);
    await page.locator('#dialog[open] #second').waitFor();
    expect(await page.locator('#dialog').innerText()).toContain(`Premier fichier déjà reçu : ${positions.name}`);
    await page.setInputFiles('#dialog[open] #second', positions); // deux fois le même : refusé, la fenêtre reste
    await page.click('#ok');
    await expect.poll(() => page.locator('#dialog[open]').innerText()).toContain('choisissez l’autre');
    await page.click('#cancel');
    await expect.poll(() => page.locator('#notice').innerText()).toContain('import refusé');
    await page.setInputFiles('#file', positions);
    await page.setInputFiles('#dialog[open] #second', operations);
    await page.click('#ok');
    await expect.poll(() => page.locator('#notice').innerText()).toContain('2 donnée(s)');
    await page.setInputFiles('#file', [operations, positions]);
    await expect.poll(() => page.locator('#notice').innerText()).toContain('0 donnée(s)');
    expect(await page.locator('#dialog[open]').count()).toBe(0);
    // Un fichier renommé ne donne plus la date : elle est demandée.
    await page.setInputFiles('#file', [operations, file('positions.xlsx', positionRows)]);
    await page.fill('#dialog[open] #day', '2025-04-01');
    await page.click('#ok');
    await expect.poll(() => page.locator('#notice').innerText()).toContain('1 donnée(s)');
    expect(errors).toEqual([]);
  }, 60000);
});
