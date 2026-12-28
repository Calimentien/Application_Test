const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: 'exceptZero' });

export const eur = (n) => (n === null || n === undefined ? '—' : money.format(n));
export const pct = (n) => (n === null || n === undefined ? '—' : percent.format(n));
export const day = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const cents = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
/** Montant au centime (« eur » arrondit à l'euro). */
export const euros = (n) => cents.format(n);
/** Classe de couleur d'un gain ou d'une perte. */
export const sign = (n) => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
export const todayIso = () => new Date().toLocaleDateString('sv-SE');
