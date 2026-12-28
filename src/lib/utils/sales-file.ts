// Membaca data penjualan dari Excel/CSV milik pengguna dan menulis CSV.
import type { Currency, DocumentItemUnit, DocumentLanguage, DocumentStatus, PaymentMethod } from '$lib/types';

export type Cell = string | number | boolean | Date | null;

// Kolom contoh format. Judul di file impor harus sama dengan salah satu nama di sini.
export const importFields = [
  { key: 'number', id: 'Nomor Invoice', en: 'Invoice Number', required: false, hintId: 'Boleh kosong, nanti diberi nomor otomatis.', hintEn: 'Optional. A number is generated when empty.' },
  { key: 'date', id: 'Tanggal', en: 'Date', required: true, hintId: 'Tanggal transaksi, hari/bulan/tahun. Contoh 15/01/2026.', hintEn: 'Day/month/year, for example 15/01/2026.' },
  { key: 'dueDate', id: 'Jatuh Tempo', en: 'Due Date', required: false, hintId: 'Boleh kosong, disamakan dengan Tanggal.', hintEn: 'Optional. Same as Date when empty.' },
  { key: 'client', id: 'Nama Klien', en: 'Client Name', required: true, hintId: 'Nama pembeli atau pelanggan.', hintEn: 'Customer name.' },
  { key: 'description', id: 'Deskripsi', en: 'Description', required: false, hintId: 'Nama barang atau jasa.', hintEn: 'Product or service.' },
  { key: 'quantity', id: 'Jumlah', en: 'Quantity', required: false, hintId: 'Boleh kosong, dianggap 1.', hintEn: 'Optional. 1 when empty.' },
  { key: 'unit', id: 'Satuan', en: 'Unit', required: false, hintId: 'qty, hrs (jam), atau mandays (hari).', hintEn: 'qty, hrs or mandays.' },
  { key: 'price', id: 'Harga Satuan', en: 'Unit Price', required: true, hintId: 'Harga per satuan, angka saja.', hintEn: 'Price per unit, numbers only.' },
  { key: 'tax', id: 'Pajak', en: 'Tax', required: false, hintId: 'Nominal pajak per invoice (bukan persen).', hintEn: 'Tax amount per invoice, not a percentage.' },
  { key: 'currency', id: 'Mata Uang', en: 'Currency', required: false, hintId: 'IDR, AUD, atau USD. Kosong berarti IDR.', hintEn: 'IDR, AUD or USD. IDR when empty.' },
  { key: 'status', id: 'Status', en: 'Status', required: false, hintId: 'Lunas, Belum lunas, atau Batal.', hintEn: 'Paid, Unpaid or Cancelled.' },
  { key: 'method', id: 'Metode Bayar', en: 'Payment Method', required: false, hintId: 'Transfer, Tunai, QRIS, PayPal, atau E-Wallet.', hintEn: 'Bank Transfer, Cash, QRIS, PayPal or E-Wallet.' },
  { key: 'company', id: 'Perusahaan', en: 'Company', required: false, hintId: 'Perusahaan klien.', hintEn: "Client's company." },
  { key: 'email', id: 'Email', en: 'Email', required: false, hintId: 'Email klien.', hintEn: "Client's email." },
  { key: 'phone', id: 'Telepon', en: 'Phone', required: false, hintId: 'Nomor telepon atau WhatsApp.', hintEn: 'Phone or WhatsApp number.' },
  { key: 'address', id: 'Alamat', en: 'Address', required: false, hintId: 'Alamat klien.', hintEn: "Client's address." }
] as const;

export type ImportField = (typeof importFields)[number]['key'];
export type ColumnMapping = Partial<Record<ImportField, number>>;

export type ImportInvoice = {
  number: string;
  issueDate: string;
  dueDate: string;
  client: { name: string; company: string; address: string; phone: string; email: string };
  currency: Currency;
  status: DocumentStatus;
  paymentMethod: PaymentMethod;
  tax: number;
  items: { description: string; quantity: number; unit: DocumentItemUnit; unitPrice: number }[];
};

export type ImportError = { row: number; message: string };

const clean = (value: Cell | undefined): string => (value === null || value === undefined ? '' : String(value).trim());
// Kolom dicocokkan persis dengan contoh format; kolom asing ditolak supaya data tidak hilang diam-diam.
export function readHeader(row: Cell[]): { mapping: ColumnMapping; unknown: string[]; missing: ImportField[] } {
  const mapping: ColumnMapping = {};
  const unknown: string[] = [];

  row.forEach((cell, column) => {
    const title = clean(cell);
    if (!title) return;

    const field = importFields.find((item) => [item.id, item.en].some((name) => name.toLowerCase() === title.toLowerCase()));
    if (field && mapping[field.key] === undefined) mapping[field.key] = column;
    else unknown.push(title);
  });

  return { mapping, unknown, missing: importFields.filter((field) => field.required && mapping[field.key] === undefined).map((field) => field.key) };
}

export function parseAmount(value: Cell | undefined): number | null {
  if (typeof value === 'number') return value;

  const text = clean(value).replace(/[^\d.,-]/g, '').replace(/[.,]-?$/, '');
  if (!/\d/.test(text)) return null;

  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  let decimal = '';
  if (dot >= 0 && comma >= 0) decimal = dot > comma ? '.' : ',';
  else {
    const mark = dot >= 0 ? '.' : ',';
    const parts = text.split(mark);
    // "1.500" dan "1.500.000" berarti ribuan; "12,5" berarti desimal.
    if (parts.length === 2 && parts[1].length !== 3) decimal = mark;
  }

  const normalized = [...text].filter((char) => /[\d-]/.test(char) || char === decimal).join('').replace(',', '.');
  const result = Number(normalized);

  return Number.isFinite(result) ? result : null;
}

const months: Record<string, number> = { jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, nop: 11, des: 12, dec: 12 };

// Angka seperti 03/04/2026 dibaca hari/bulan/tahun.
export function parseDate(value: Cell | undefined): string {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  // Nomor seri tanggal Excel pada sel yang tidak diformat sebagai tanggal.
  if (typeof value === 'number') return value > 20000 && value < 80000 ? new Date(Math.round(value - 25569) * 86400000).toISOString().slice(0, 10) : '';

  const text = clean(value);
  let year = 0;
  let month = 0;
  let day = 0;
  let match = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);

  if (match) [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  else if ((match = text.match(/^(\d{1,2})[-/. ](\d{1,2}|[a-z]+)[-/. ](\d{2}|\d{4})$/i))) {
    day = Number(match[1]);
    month = /\d/.test(match[2]) ? Number(match[2]) : months[match[2].slice(0, 3).toLowerCase()] || 0;
    year = Number(match[3]) + (match[3].length === 2 ? 2000 : 0);
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  const valid = year > 1900 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;

  return valid ? date.toISOString().slice(0, 10) : '';
}

function parseStatus(value: string): DocumentStatus {
  const text = value.toLowerCase();
  if (/batal|cancel/.test(text)) return 'cancelled';
  if (/belum|unpaid|not|piutang|tempo|pending/.test(text)) return 'draft';

  return /lunas|paid|sudah|dibayar/.test(text) ? 'paid' : 'draft';
}

function parseMethod(value: string): PaymentMethod {
  const text = value.toLowerCase();
  if (text.includes('paypal')) return 'PayPal';
  if (/tunai|cash|kontan/.test(text)) return 'Tunai';
  if (text.includes('qris')) return 'QRIS';
  if (/wallet|gopay|ovo|dana|shopee/.test(text)) return 'E-Wallet';

  return 'Bank Transfer';
}

function parseCurrency(value: string): Currency | null {
  const text = value.toUpperCase().replace('.', '');
  if (!text || text === 'IDR' || text === 'RP' || text === 'RUPIAH') return 'IDR';

  return text === 'AUD' || text === 'USD' ? text : null;
}

// Baris dengan nomor invoice sama digabung menjadi satu invoice dengan beberapa item.
export function buildInvoices(rows: Cell[][], mapping: ColumnMapping, language: DocumentLanguage): { invoices: ImportInvoice[]; errors: ImportError[] } {
  const isEnglish = language === 'en';
  const groups = new Map<string, ImportInvoice>();
  const broken = new Set<string>();
  const errors: ImportError[] = [];

  rows.slice(1).forEach((row, offset) => {
    if (!row.some((cell) => clean(cell))) return;

    const line = offset + 2;
    const cell = (field: ImportField): Cell => (mapping[field] === undefined ? null : (row[mapping[field]] ?? null));
    const number = clean(cell('number'));
    const key = number ? number.toLowerCase() : `#${line}`;
    const name = clean(cell('client'));
    const issueDate = parseDate(cell('date'));
    const dueDate = clean(cell('dueDate')) ? parseDate(cell('dueDate')) : issueDate;
    const currency = parseCurrency(clean(cell('currency')));
    const quantity = clean(cell('quantity')) ? parseAmount(cell('quantity')) : 1;
    const unitPrice = parseAmount(cell('price'));

    const problems = [
      !name && (isEnglish ? 'client name is empty' : 'nama klien kosong'),
      !issueDate && (isEnglish ? 'date is empty or unreadable' : 'tanggal kosong atau tidak terbaca'),
      !dueDate && clean(cell('dueDate')) !== '' && (isEnglish ? 'due date is unreadable' : 'jatuh tempo tidak terbaca'),
      !currency && (isEnglish ? 'currency must be IDR, AUD or USD' : 'mata uang harus IDR, AUD, atau USD'),
      (quantity === null || quantity <= 0) && (isEnglish ? 'quantity must be above 0' : 'jumlah harus di atas 0'),
      (unitPrice === null || unitPrice < 0) && (isEnglish ? 'price is empty or unreadable' : 'harga kosong atau tidak terbaca')
    ].filter(Boolean);

    const group = groups.get(key);
    if (group && !problems.length && (group.client.name.toLowerCase() !== name.toLowerCase() || group.currency !== currency)) {
      problems.push(isEnglish ? 'same invoice number with a different client or currency' : 'nomor invoice sama tetapi klien atau mata uangnya berbeda');
    }

    if (problems.length) {
      errors.push({ row: line, message: problems.join(', ') });
      broken.add(key);
      return;
    }

    const unit = clean(cell('unit')).toLowerCase();
    const item = {
      description: clean(cell('description')) || (isEnglish ? 'Sales' : 'Penjualan'),
      quantity: quantity as number,
      unit: (/^(hrs?|hours?|jam)$/.test(unit) ? 'hrs' : /^(mandays?|hari)$/.test(unit) ? 'mandays' : 'qty') as DocumentItemUnit,
      unitPrice: Math.round((unitPrice as number) * 100) / 100
    };

    if (group) {
      group.items.push(item);
      return;
    }

    groups.set(key, {
      number,
      issueDate,
      dueDate,
      client: { name, company: clean(cell('company')), address: clean(cell('address')), phone: clean(cell('phone')), email: clean(cell('email')) },
      currency: currency as Currency,
      status: parseStatus(clean(cell('status'))),
      paymentMethod: parseMethod(clean(cell('method'))),
      tax: parseAmount(cell('tax')) || 0,
      items: [item]
    });
  });

  // Invoice dengan satu baris bermasalah tidak diimpor sebagian.
  broken.forEach((key) => groups.delete(key));

  return { invoices: [...groups.values()], errors };
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0];
  const delimiter = [';', ',', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[index + 1] === '"') cell += source[++index];
      else quoted = false;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) rows.push([...row, cell]);

  return rows;
}

// Excel berbahasa Indonesia memakai ";" sebagai pemisah dan "," untuk desimal.
export function toCsv(rows: (string | number)[][], language: DocumentLanguage): string {
  const delimiter = language === 'en' ? ',' : ';';
  const format = (value: string | number): string => {
    if (typeof value === 'number') return language === 'en' ? String(value) : String(value).replace('.', ',');
    // Teks berawalan =, +, -, @ bisa dijalankan Excel sebagai rumus.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

    return /["\r\n;,]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };

  return `\uFEFF${rows.map((row) => row.map(format).join(delimiter)).join('\r\n')}\r\n`;
}
