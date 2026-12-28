// Layout template invoice "Profesional". Satu sumber untuk preview (SVG) dan PDF,
// dengan satuan px pada kertas A4 794 x 1123.
import type { CompanySettings, DocumentDraft } from '$lib/types';
import { calculateSubtotal, calculateTotal, currencyNames, formatDocumentDate, formatMoney, sanitizeNumber } from './format';
import { getDocumentConfig, getPaymentMethodLabel } from '$lib/document-config';
import { richTextToLines } from './rich-text';

export type Primitive =
  | { type: 'text'; x: number; y: number; text: string; size: number; bold: boolean; color: string; align: 'left' | 'center' | 'right'; spacing: number; href?: string }
  | { type: 'rect'; x: number; y: number; width: number; height: number; color: string };

export type Measure = (text: string, size: number, bold: boolean) => number;

export const modernPage = { width: 794, height: 1123 };

const left = 68;
const right = 726;
const contentBottom = 1020;

const ink = '#0f172a';
const blue = '#1d4ed8';
const slate = '#475569';
const muted = '#64748b';
const border = '#cbd5e1';
const soft = '#f8fafc';

const labels = {
  en: {
    billedTo: { offer: 'QUOTED TO', invoice: 'BILLED TO', receipt: 'RECEIVED FROM' },
    project: 'Project', date: 'Issue Date', paidDate: 'Payment Date', validUntil: 'Valid Until', currency: 'Currency',
    no: 'NO.', description: 'DESCRIPTION', qty: 'QTY', unitPrice: 'UNIT PRICE', amount: 'AMOUNT', subtotal: 'Subtotal', tax: 'Tax',
    payment: 'PAYMENT INSTRUCTIONS', received: 'PAYMENT RECEIVED', method: 'Payment Method', invoiceRef: 'Invoice', bank: 'Bank Name', swift: 'SWIFT / BIC Code', account: 'Account Number', holder: 'Account Name',
    country: 'Country', paypal: 'PayPal Account', paypalLink: 'PayPal Link', link: 'Payment Link', reference: 'Reference', page: 'Page', of: 'of',
    closing: {
      offer: 'Thank you for the opportunity. Please let us know if you would like to proceed with this quotation.',
      invoice: 'Thank you for your business. Please include the invoice reference number with your payment.',
      receipt: 'Thank you. Your payment has been received.'
    }
  },
  id: {
    billedTo: { offer: 'DITAWARKAN KEPADA', invoice: 'DITAGIHKAN KEPADA', receipt: 'DITERIMA DARI' },
    project: 'Proyek', date: 'Tanggal Terbit', paidDate: 'Tanggal Bayar', validUntil: 'Berlaku Sampai', currency: 'Mata Uang',
    no: 'NO.', description: 'DESKRIPSI', qty: 'QTY', unitPrice: 'HARGA SATUAN', amount: 'JUMLAH', subtotal: 'Subtotal', tax: 'Pajak',
    payment: 'INSTRUKSI PEMBAYARAN', received: 'PEMBAYARAN DITERIMA', method: 'Metode Bayar', invoiceRef: 'Invoice', bank: 'Nama Bank', swift: 'Kode SWIFT / BIC', account: 'No. Rekening', holder: 'Atas Nama',
    country: 'Negara', paypal: 'Akun PayPal', paypalLink: 'Link PayPal', link: 'Link Pembayaran', reference: 'Referensi', page: 'Halaman', of: 'dari',
    closing: {
      offer: 'Terima kasih atas kesempatannya. Mohon konfirmasi apabila penawaran ini ingin dilanjutkan.',
      invoice: 'Terima kasih atas kerja samanya. Mohon cantumkan nomor referensi invoice saat melakukan pembayaran.',
      receipt: 'Terima kasih. Pembayaran Anda telah kami terima.'
    }
  }
};

function wrap(value: string, size: number, bold: boolean, maxWidth: number, measure: Measure): string[] {
  const lines: string[] = [];
  let current = '';

  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;

    if (measure(next, size, bold) <= maxWidth) {
      current = next;
      continue;
    }

    if (current) lines.push(current);
    current = word;

    while (current.length > 1 && measure(current, size, bold) > maxWidth) {
      let cut = current.length - 1;
      while (cut > 1 && measure(current.slice(0, cut), size, bold) > maxWidth) cut -= 1;
      lines.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }

  if (current) lines.push(current);

  return lines;
}

function fit(value: string, size: number, bold: boolean, maxWidth: number, measure: Measure): number {
  let fitted = size;
  while (fitted > 7 && measure(value, fitted, bold) > maxWidth) fitted -= 0.5;

  return fitted;
}

export function layoutModernInvoice(document: DocumentDraft, company: CompanySettings, measure: Measure): Primitive[][] {
  const t = labels[document.language];
  const config = getDocumentConfig(document.documentType, document.language);
  const type = document.documentType;
  const money = (value: number) => formatMoney(value, document.currency);
  const projectName = document.projectName.trim();
  const projectShort = projectName.replace(/\s*\([^)]*\)\s*$/, '');
  const kicker = [document.projectCode.trim(), projectShort].filter(Boolean).join(' — ');
  const issuer = company.displayName || company.name;

  const pages: Primitive[][] = [[]];
  let page = pages[0];
  let y = 0;

  function text(value: string, x: number, baseline: number, size: number, options: { bold?: boolean; color?: string; align?: 'left' | 'center' | 'right'; spacing?: number; href?: string } = {}): void {
    if (!value) return;
    page.push({ type: 'text', x, y: baseline, text: value, size, bold: options.bold ?? false, color: options.color ?? ink, align: options.align ?? 'left', spacing: options.spacing ?? 0, href: options.href });
  }

  function rect(x: number, top: number, width: number, height: number, color: string): void {
    page.push({ type: 'rect', x, y: top, width, height, color });
  }

  function newPage(): void {
    page = [];
    pages.push(page);
    y = 68;
  }

  function ensure(height: number): void {
    if (y + height > contentBottom) newPage();
  }

  // Header
  text(kicker.toUpperCase(), left, 80, 12, { bold: true, color: blue, spacing: 1.2 });
  text(issuer, left, 113, fit(issuer, 22, true, 420, measure), { bold: true });
  text(document.language === 'en' ? company.serviceLineEn : company.serviceLine, left, 141, 13, { color: slate });
  text(config.title, right, 95, 30, { bold: true, align: 'right', spacing: 1.2 });
  text(document.documentNumber, right, 121, fit(document.documentNumber, 13, true, 230, measure), { bold: true, color: blue, align: 'right' });
  rect(left, 163, right - left, 2.5, ink);

  // Penerima
  text(t.billedTo[type], left, 202, 12, { bold: true, color: muted, spacing: 1 });
  let recipientY = 232;
  for (const line of wrap(document.customerName, 16, true, 310, measure)) {
    text(line, left, recipientY, 16, { bold: true });
    recipientY += 22;
  }
  recipientY += 1;
  const recipientLines = [
    document.customerCompany,
    projectName ? `${t.project}: ${projectName}` : '',
    document.customerAddress,
    [document.customerPhone, document.customerEmail].filter(Boolean).join(' · ')
  ];
  for (const value of recipientLines) {
    for (const line of wrap(value, 13, false, 310, measure)) {
      text(line, left, recipientY, 13, { color: slate });
      recipientY += 19;
    }
  }

  // Meta
  const meta = [
    [config.numberInputLabel, document.documentNumber],
    [type === 'receipt' ? t.paidDate : t.date, formatDocumentDate(document.issueDate, document.language, 'numeric')],
    ...(type === 'offer' ? [[t.validUntil, formatDocumentDate(document.dueDate, document.language, 'numeric')]] : []),
    [t.currency, `${document.currency} (${currencyNames[document.currency]})`]
  ];
  const valueWidth = Math.min(230, Math.max(...meta.map(([, value]) => measure(value, 13, true))));
  meta.forEach(([label, value], index) => {
    const baseline = 206 + index * 26;
    text(`${label}:`, right - valueWidth - 16, baseline, 13, { bold: true, color: muted, align: 'right' });
    text(value, right, baseline, fit(value, 13, true, 230, measure), { bold: true, align: 'right' });
  });

  // Tabel
  function tableHeader(): void {
    rect(left, y, right - left, 42, ink);
    const baseline = y + 25;
    const style = { bold: true, color: '#ffffff', spacing: 0.6 };
    text(t.no, 82, baseline, 12, style);
    text(t.description, 134, baseline, 12, style);
    text(t.qty, 462, baseline, 12, { ...style, align: 'center' });
    text(t.unitPrice, 561, baseline, 12, { ...style, align: 'center' });
    text(t.amount, 712, baseline, 12, { ...style, align: 'right' });
    y += 42;
  }

  y = Math.max(293, recipientY + 20);
  tableHeader();

  document.items.forEach((item, index) => {
    const titles = wrap(item.description || '-', 14, true, 286, measure);
    let details = richTextToLines(item.note).flatMap((line) => wrap(line, 12, false, 286, measure));
    const quantity = sanitizeNumber(item.quantity);
    const unitLabel = item.unit === 'qty' ? '' : item.unit === 'hrs' ? ' hrs' : ' mandays';
    let first = true;

    do {
      const titleHeight = first ? titles.length * 21 : 0;
      const minimum = titleHeight + 40 + (details.length > 0 ? 24 : 0);

      if (y + minimum > contentBottom) {
        newPage();
        tableHeader();
      }

      const room = Math.max(1, Math.floor((contentBottom - y - titleHeight - 40) / 19));
      const chunk = details.slice(0, room);
      details = details.slice(chunk.length);
      let baseline = y + 29;

      if (first) {
        text(String(index + 1), 82, baseline, 14);
        const qtyText = `${quantity}${unitLabel}`;
        text(qtyText, 462, baseline, fit(qtyText, 13.5, false, 80, measure), { align: 'center' });
        text(money(item.unitPrice), 561, baseline, fit(money(item.unitPrice), 13.5, false, 108, measure), { align: 'center' });
        const amount = money(quantity * sanitizeNumber(item.unitPrice));
        text(amount, 712, baseline, fit(amount, 13.5, false, 92, measure), { align: 'right' });

        for (const line of titles) {
          text(line, 134, baseline, 14, { bold: true });
          baseline += 21;
        }
        baseline += 2;
      }

      for (const line of chunk) {
        text(line, 134, baseline, 12, { color: slate });
        baseline += 19;
      }

      y = baseline + (chunk.length > 0 ? 2 : 0);
      rect(left, y, right - left, 1.5, border);
      first = false;
    } while (details.length > 0);
  });

  // Total
  const tax = sanitizeNumber(document.tax);
  const totalRows: [string, string][] = [[t.subtotal, money(calculateSubtotal(document.items))]];
  if (tax > 0) totalRows.push([t.tax, money(tax)]);

  ensure(totalRows.length * 26 + 90);
  y += 12;
  for (const [label, value] of totalRows) {
    text(label, 555, y + 22, 13, { bold: true, color: slate, align: 'right' });
    text(value, 712, y + 22, fit(value, 13, true, 145, measure), { bold: true, align: 'right' });
    y += 26;
  }
  y += 8;
  const total = money(calculateTotal(document.items, document.tax));
  rect(410, y, right - 410, 47, soft);
  rect(410, y, right - 410, 2.5, ink);
  rect(410, y + 46, right - 410, 2.5, ink);
  text(config.totalLabel, 555, y + 29, 14, { bold: true, align: 'right' });
  text(total, 712, y + 29, fit(total, 15, true, 145, measure), { bold: true, color: blue, align: 'right' });
  y += 49;

  // Instruksi pembayaran
  const reference: [string, string, string?] = [t.reference, document.documentNumber];
  const paypalUrl = /^https?:\/\//i.test(company.paypalLink) ? company.paypalLink : undefined;
  let rows: [string, string, string?][];

  if (type === 'offer') {
    rows = [];
  } else if (type === 'receipt') {
    rows = [[t.method, getPaymentMethodLabel(document.paymentMethod, document.language)], [t.invoiceRef, document.sourceNumber], reference];
  } else if (document.paymentMethod === 'PayPal') {
    rows = [[t.method, 'PayPal'], [t.paypal, company.paypalAccount], [t.link, company.paypalLink, paypalUrl], reference];
  } else if (document.paymentMethod === 'Bank Transfer') {
    rows = [
      [t.bank, company.bankName],
      [t.swift, company.bankSwiftCode],
      [t.account, company.bankAccountNumber],
      [t.holder, company.bankAccountHolder],
      [t.country, company.bankCountry],
      [t.paypal, company.paypalAccount],
      [t.paypalLink, company.paypalLink, paypalUrl],
      reference
    ];
  } else {
    rows = [[t.method, document.paymentMethod], reference];
  }

  const paymentRows = rows
    .filter(([, value]) => value)
    .map(([label, value, href]) => ({ label, href, lines: wrap(value, 12.5, Boolean(href), 480, measure) }));
  const lineTotal = paymentRows.reduce((sum, row) => sum + row.lines.length, 0);
  const boxHeight = 54 + lineTotal * 24 + 2;

  if (paymentRows.length > 0) {
    ensure(boxHeight + 29);
    y += 29;
    rect(left, y, right - left, boxHeight, soft);
    rect(left, y, 3.5, boxHeight, blue);
    text(type === 'receipt' ? t.received : t.payment, 86, y + 27, 13, { bold: true, spacing: 0.8 });

    let rowY = y + 57;
    for (const row of paymentRows) {
      text(`${row.label}:`, 86, rowY, 12.5, { bold: true, color: slate });
      for (const line of row.lines) {
        text(line, 226, rowY, 12.5, row.href ? { bold: true, color: blue, href: row.href } : {});
        if (row.href) rect(226, rowY + 2, measure(line, 12.5, true), 1, blue);
        rowY += 24;
      }
    }
    y += boxHeight;
  }

  // Penutup
  const closing = wrap(document.serviceNote || t.closing[type], 12.5, false, right - left, measure);
  y += 18;
  for (const line of closing) {
    ensure(20);
    text(line, left, y + 20, 12.5, { color: slate });
    y += 20;
  }

  // Footer
  const footer = [kicker ? [document.projectCode.trim(), projectShort].filter(Boolean).join(' — ') : issuer, document.documentNumber].filter(Boolean).join(' | ');
  pages.forEach((current, index) => {
    page = current;
    rect(left, 1045, right - left, 1, border);
    text(footer, left, 1073, fit(footer, 10.5, false, 540, measure), { color: muted });
    text(`${t.page} ${index + 1} ${t.of} ${pages.length}`, right, 1073, 10.5, { color: muted, align: 'right' });
  });

  return pages;
}
