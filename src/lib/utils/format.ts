import type { Currency, DocumentItem, DocumentLanguage } from '$lib/types';

export function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');

  return `${year}-${month}-${day}`;
}

export function addDays(value: string, amount: number): string {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + amount);

  return toDateInputValue(date);
}

export function formatDocumentDate(value: string, language: DocumentLanguage, day: 'numeric' | '2-digit' = '2-digit'): string {
  if (!value) return '-';

  const date = new Date(`${value}T00:00:00`);

  return new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', {
    day,
    month: 'long',
    year: 'numeric'
  }).format(date);
}

export function formatDateIndonesia(value: string): string {
  return formatDocumentDate(value, 'id');
}

export const currencyNames: Record<Currency, string> = {
  IDR: 'Indonesian Rupiah',
  AUD: 'Australian Dollar',
  USD: 'US Dollar'
};

export function formatMoney(value: number, currency: Currency): string {
  const decimals = currency === 'IDR' ? 0 : 2;
  const number = new Intl.NumberFormat(currency === 'IDR' ? 'id-ID' : 'en-AU', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value || 0);

  return `${currency} ${number}`;
}

export function formatCurrency(value: number, currency: Currency = 'IDR'): string {
  if (currency !== 'IDR') return formatMoney(value, currency);

  return `Rp ${new Intl.NumberFormat('id-ID').format(Math.round(value || 0))}`;
}

// Total lintas dokumen dikelompokkan per mata uang, tidak dijumlahkan mentah.
export function formatTotals(documents: { total: number; currency: Currency }[]): string {
  const totals = new Map<Currency, number>();

  for (const document of documents) {
    totals.set(document.currency, (totals.get(document.currency) || 0) + document.total);
  }

  if (totals.size === 0) return formatCurrency(0);

  return Array.from(totals, ([currency, total]) => formatCurrency(total, currency)).join(' + ');
}

export function sanitizeNumber(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;

  return Math.round(value * 100) / 100;
}

export function calculateSubtotal(items: DocumentItem[]): number {
  return items.reduce((total, item) => total + sanitizeNumber(item.quantity) * sanitizeNumber(item.unitPrice), 0);
}

export function calculateTotal(items: DocumentItem[], tax: number): number {
  return calculateSubtotal(items) + sanitizeNumber(tax);
}

export function cleanPdfFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9-_]/g, '-').replace(/-+/g, '-');
}
