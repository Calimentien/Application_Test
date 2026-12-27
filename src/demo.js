// Données fictives, générées pour découvrir l'application.
export function demoData() {
  const values = [];
  const flows = [];
  const list = [
    ['Exemple Prêts', 'Portefeuille crowdlending', 'Crowdlending', 5000, 0, 0.085, 0.002],
    ['Exemple Vie', 'Assurance-vie', 'Assurance-vie / PER', 10000, 200, 0.035, 0.008],
    ['Exemple Bourse', 'PEA', 'PEA / compte-titres', 8000, 300, 0.07, 0.035],
    ['Exemple Banque', 'Livret A', 'Livrets', 12000, 0, 0.022, 0],
    ['Exemple Pierre', 'SCPI', 'SCPI', 15000, 0, -0.01, 0.003],
    ['Exemple Crypto', 'Portefeuille', 'Crypto', 2000, 0, 0.12, 0.12],
  ];
  const categories = {};
  list.forEach(([organisme, name, category, initial, monthly, rate, swing], n) => {
    const id = `${organisme}|${name}`;
    categories[id] = category;
    let value = initial;
    for (let m = 0; m <= 36; m++) {
      const date = new Date(Date.UTC(2023, 11 + m, 1)).toISOString().slice(0, 10);
      const base = { id, organisme, name, date };
      if (m > 0) {
        value = value * (1 + rate / 12 + swing * Math.sin(m * 1.7 + n * 2)) + monthly;
      }
      const paid = m === 0 ? initial : monthly;
      if (paid) flows.push({ ...base, kind: 'versement', amount: paid });
      if (category === 'SCPI' && m > 0 && m % 3 === 0) flows.push({ ...base, kind: 'revenu', amount: 170 });
      values.push({ ...base, value: Math.round(value * 100) / 100 });
    }
  });
  return { values, flows, categories };
}
