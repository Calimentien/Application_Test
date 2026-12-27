const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'exceptZero' });

export const eur = (n) => (n === null || n === undefined ? '—' : money.format(n));
export const pct = (n) => (n === null || n === undefined ? '—' : percent.format(n));
export const day = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
