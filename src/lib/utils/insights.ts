// Angka-angka untuk halaman Analitik. Pendapatan dihitung dari invoice menurut tanggal terbit;
// aplikasi tidak menyimpan tanggal pembayaran.
import type { Currency, DocumentLanguage, DocumentRecord } from '$lib/types';
import { formatCurrency, toDateInputValue } from './format';
import { getRecurringSeries } from './recurring';

export type Period = '6' | '12' | 'year';

export type MonthPoint = { key: string; label: string; fullLabel: string; paid: number; unpaid: number };

export type ClientShare = { name: string; total: number; share: number };

export type Insights = {
  months: MonthPoint[];
  clients: ClientShare[];
  invoiced: number;
  paid: number;
  unpaid: number;
  previous: number;
  count: number;
  average: number;
  outstanding: number;
  outstandingCount: number;
  overdueCount: number;
  monthlyRecurring: number;
  quotes: number;
  quotesWon: number;
};

function monthKey(year: number, month: number): string {
  const date = new Date(year, month, 1);

  return toDateInputValue(date).slice(0, 7);
}

export function getInsights(documents: DocumentRecord[], currency: Currency, period: Period, language: DocumentLanguage, today = new Date()): Insights {
  const length = period === 'year' ? today.getMonth() + 1 : Number(period);
  const locale = language === 'en' ? 'en-US' : 'id-ID';
  const months: MonthPoint[] = Array.from({ length }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth() - (length - 1 - index), 1);

    return { key: toDateInputValue(date).slice(0, 7), label: date.toLocaleDateString(locale, { month: 'short', year: '2-digit' }), fullLabel: date.toLocaleDateString(locale, { month: 'long', year: 'numeric' }), paid: 0, unpaid: 0 };
  });
  const byMonth = new Map(months.map((month) => [month.key, month]));
  const previousKeys = new Set(Array.from({ length }, (_, index) => monthKey(today.getFullYear(), today.getMonth() - length - index)));

  const invoices = documents.filter((document) => document.documentType === 'invoice' && document.currency === currency && document.status !== 'cancelled');
  const inRange = invoices.filter((document) => byMonth.has(document.issueDate.slice(0, 7)));
  const totals = new Map<string, number>();

  for (const invoice of inRange) {
    const month = byMonth.get(invoice.issueDate.slice(0, 7));
    if (month) month[invoice.status === 'paid' ? 'paid' : 'unpaid'] += invoice.total;
    const name = invoice.customerName.trim() || '-';
    totals.set(name, (totals.get(name) || 0) + invoice.total);
  }

  const sum = (list: DocumentRecord[]) => list.reduce((total, document) => total + document.total, 0);
  const invoiced = sum(inRange);
  const paid = sum(inRange.filter((document) => document.status === 'paid'));
  const unpaidAll = invoices.filter((document) => document.status !== 'paid');
  const ranked = [...totals].sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, 5);
  const rest = ranked.slice(5).reduce((total, [, value]) => total + value, 0);
  if (rest > 0) top.push([language === 'en' ? 'Others' : 'Lainnya', rest]);
  const quotes = documents.filter((document) => document.documentType === 'offer' && document.currency === currency && byMonth.has(document.issueDate.slice(0, 7)));
  const todayValue = toDateInputValue(today);

  return {
    months,
    clients: top.map(([name, total]) => ({ name, total, share: invoiced ? total / invoiced : 0 })),
    invoiced,
    paid,
    unpaid: invoiced - paid,
    previous: sum(invoices.filter((document) => previousKeys.has(document.issueDate.slice(0, 7)))),
    count: inRange.length,
    average: inRange.length ? invoiced / inRange.length : 0,
    outstanding: sum(unpaidAll),
    outstandingCount: unpaidAll.length,
    overdueCount: unpaidAll.filter((document) => document.dueDate < todayValue).length,
    monthlyRecurring: getRecurringSeries(documents)
      .filter((series) => series.latest.currency === currency)
      .reduce((total, { latest }) => total + (latest.repeat === 'weekly' ? (latest.total * 52) / 12 : latest.total), 0),
    quotes: quotes.length,
    quotesWon: quotes.filter((quote) => documents.some((document) => document.sourceId === quote.id && document.documentType === 'invoice')).length
  };
}

export function changePercent(data: Insights): number | null {
  return data.previous ? Math.round(((data.invoiced - data.previous) / data.previous) * 100) : null;
}

// Kesimpulan dalam kalimat biasa, hanya yang datanya ada.
export function getHighlights(data: Insights, currency: Currency, language: DocumentLanguage): string[] {
  const english = language === 'en';
  const money = (value: number) => formatCurrency(value, currency);
  const lines: string[] = [];

  if (data.count === 0) return [english ? 'No invoices in this period.' : 'Belum ada invoice pada periode ini.'];

  const change = changePercent(data);
  if (change !== null) {
    lines.push(
      english
        ? `Invoiced ${Math.abs(change)}% ${change >= 0 ? 'more' : 'less'} than the previous period.`
        : `Nilai tagihan ${change >= 0 ? 'naik' : 'turun'} ${Math.abs(change)}% dibanding periode sebelumnya.`
    );
  }

  const best = data.months.reduce((max, month) => (month.paid + month.unpaid > max.paid + max.unpaid ? month : max));
  lines.push(english ? `Best month: ${best.fullLabel}, ${money(best.paid + best.unpaid)}.` : `Bulan terbaik: ${best.fullLabel}, ${money(best.paid + best.unpaid)}.`);

  const first = data.clients[0];
  if (first) {
    const share = Math.round(first.share * 100);
    const warning = share >= 50 ? (english ? ' Income depends heavily on one client.' : ' Pendapatan sangat bergantung pada satu klien.') : '';
    lines.push((english ? `${first.name} is the largest client at ${share}%.` : `Klien terbesar ${first.name}, ${share}% dari total.`) + warning);
  }

  if (data.outstandingCount) {
    lines.push(
      english
        ? `${data.outstandingCount} unpaid invoice(s) worth ${money(data.outstanding)}, ${data.overdueCount} past the due date.`
        : `${data.outstandingCount} invoice belum dibayar senilai ${money(data.outstanding)}, ${data.overdueCount} di antaranya lewat jatuh tempo.`
    );
  } else {
    lines.push(english ? 'All invoices are paid.' : 'Semua invoice sudah lunas.');
  }

  if (data.monthlyRecurring) {
    lines.push(
      english
        ? `Recurring billing is worth about ${money(data.monthlyRecurring)} a month.`
        : `Tagihan berulang bernilai sekitar ${money(data.monthlyRecurring)} per bulan.`
    );
  }

  if (data.quotes) {
    lines.push(english ? `${data.quotesWon} of ${data.quotes} quotations became invoices.` : `${data.quotesWon} dari ${data.quotes} penawaran berlanjut jadi invoice.`);
  }

  return lines;
}
