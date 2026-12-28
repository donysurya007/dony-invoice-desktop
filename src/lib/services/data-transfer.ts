// Backup, pemulihan, impor penjualan, dan ekspor CSV.
import { invoke } from '@tauri-apps/api/core';
import Database from '@tauri-apps/plugin-sql';
import { loadClients, loadDocuments } from '$lib/services/db';
import type { CompanySettings, DocumentLanguage } from '$lib/types';
import { createKey } from '$lib/utils/id';
import { toCsv, type ImportInvoice } from '$lib/utils/sales-file';

const dbUrl = 'sqlite:dony_invoice.db';
// Urutan penting: pengaturan, klien, dokumen, lalu data yang menempel pada dokumen.
const tables = ['settings', 'clients', 'documents', 'document_payments', 'document_attachments'] as const;

type Row = Record<string, string | number | null>;
type Statement = { sql: string; values: (string | number | null)[] };
export type Backup = { app: 'dony-invoice'; version: 1; createdAt: string; tables: Record<(typeof tables)[number], Row[]> };

function runTransaction(statements: Statement[]): Promise<void> {
  return invoke('run_transaction', { db: dbUrl, statements });
}

function insert(table: string, row: Row): Statement {
  const columns = Object.keys(row);

  return { sql: `INSERT INTO ${table}(${columns.join(', ')}) VALUES(${columns.map(() => '?').join(', ')})`, values: Object.values(row) };
}

async function createBackup(): Promise<Backup> {
  const db = await Database.load(dbUrl);
  const data = {} as Backup['tables'];
  for (const table of tables) {
    data[table] = await db.select<Row[]>(`SELECT * FROM ${table}`);
  }

  return { app: 'dony-invoice', version: 1, createdAt: new Date().toISOString(), tables: data };
}

export function saveFile(fileName: string, contents: string | Uint8Array, extension: 'json' | 'csv' | 'xlsx'): Promise<string> {
  const bytes = typeof contents === 'string' ? new TextEncoder().encode(contents) : contents;

  return invoke<string>('save_file', { defaultFileName: fileName, bytes: Array.from(bytes), extension });
}

export async function exportBackup(fileName: string): Promise<string> {
  return saveFile(fileName, JSON.stringify(await createBackup()), 'json');
}

// Salinan otomatis sebelum data diubah besar-besaran.
async function safetyBackup(): Promise<string> {
  return invoke<string>('save_auto_backup', { contents: JSON.stringify(await createBackup()) });
}

export function readBackup(text: string): Backup {
  let data: Backup;
  try {
    data = JSON.parse(text) as Backup;
  } catch {
    throw new Error('File ini bukan backup Dony Invoice.');
  }

  if (data?.app !== 'dony-invoice' || data.version !== 1 || !tables.every((table) => Array.isArray(data.tables?.[table]))) {
    throw new Error('File ini bukan backup Dony Invoice, atau dibuat oleh versi yang lebih baru.');
  }

  return data;
}

export async function restoreBackup(backup: Backup): Promise<string> {
  const db = await Database.load(dbUrl);
  const statements: Statement[] = [];

  for (const table of tables) {
    // Nama kolom dari file hanya dipakai bila memang ada di tabel.
    const known = new Set((await db.select<{ name: string }[]>(`PRAGMA table_info(${table})`)).map((column) => column.name));
    statements.push({ sql: `DELETE FROM ${table}`, values: [] });
    for (const row of backup.tables[table]) {
      statements.push(insert(table, Object.fromEntries(Object.entries(row).filter(([column]) => known.has(column)))));
    }
  }

  const saved = await safetyBackup();
  await runTransaction(statements);

  return saved;
}

// Nomor yang sudah ada dilewati, tidak pernah ditimpa.
export async function splitDuplicates(invoices: ImportInvoice[]): Promise<{ fresh: ImportInvoice[]; duplicates: ImportInvoice[] }> {
  const used = new Set((await loadDocuments('invoice')).map((document) => document.documentNumber.toLowerCase()));
  const fresh = invoices.filter((invoice) => !used.has(invoice.number.toLowerCase()));

  return { fresh, duplicates: invoices.filter((invoice) => used.has(invoice.number.toLowerCase())) };
}

export async function importInvoices(invoices: ImportInvoice[], company: CompanySettings): Promise<{ invoices: number; clients: number }> {
  const { fresh } = await splitDuplicates(invoices);
  const used = new Set([...(await loadDocuments('invoice')).map((document) => document.documentNumber), ...fresh.map((invoice) => invoice.number)].map((number) => number.toLowerCase()));
  const clientIds = new Map((await loadClients()).map((client) => [client.name.toLowerCase(), client.id]));
  const statements: Statement[] = [];
  const now = new Date().toISOString();
  const lastByYear = new Map<string, number>();
  let newClients = 0;

  const nextNumber = (year: string): string => {
    let sequence = lastByYear.get(year) || 0;
    let number: string;
    do {
      sequence += 1;
      number = `INV-${String(sequence).padStart(3, '0')}-DI-${year}`;
    } while (used.has(number.toLowerCase()));
    lastByYear.set(year, sequence);
    used.add(number.toLowerCase());

    return number;
  };

  for (const invoice of [...fresh].sort((a, b) => a.issueDate.localeCompare(b.issueDate))) {
    const { name, company: companyName, address, phone, email } = invoice.client;
    let clientId = clientIds.get(name.toLowerCase());
    if (!clientId) {
      clientId = createKey();
      clientIds.set(name.toLowerCase(), clientId);
      newClients += 1;
      statements.push(insert('clients', { id: clientId, name, company_name: companyName, detail: '', address, phone, email, created_at: now, updated_at: now }));
    }

    const subtotal = Math.round(invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0) * 100) / 100;
    // Waktu dibuat mengikuti tanggal invoice agar urutan daftar tetap masuk akal.
    const createdAt = `${invoice.issueDate}T00:00:00.000Z`;
    statements.push(
      insert('documents', {
        id: createKey(),
        document_type: 'invoice',
        document_number: invoice.number || nextNumber(invoice.issueDate.slice(0, 4)),
        language: company.defaultDocumentLanguage,
        issue_date: invoice.issueDate,
        due_date: invoice.dueDate,
        payment_method: invoice.paymentMethod,
        client_id: clientId,
        customer_name: name,
        customer_company: companyName,
        customer_address: address,
        customer_phone: phone,
        customer_email: email,
        customer_detail: '',
        service_note: '',
        tax: invoice.tax,
        subtotal,
        total: subtotal + invoice.tax,
        status: invoice.status,
        items_json: JSON.stringify(invoice.items.map((item) => ({ itemKey: createKey(), note: '', ...item }))),
        created_at: createdAt,
        updated_at: now,
        // Template klasik hanya mendukung Rupiah.
        template: invoice.currency === 'IDR' ? 'classic' : 'modern',
        currency: invoice.currency
      })
    );
  }

  if (statements.length) {
    await safetyBackup();
    await runTransaction(statements);
  }

  return { invoices: fresh.length, clients: newClients };
}

export async function exportCsv(from: string, to: string, language: DocumentLanguage): Promise<{ path: string; count: number }> {
  const db = await Database.load(dbUrl);
  const paid = await db.select<{ id: string; gross: number; fee: number; net: number }[]>('SELECT document_id AS id, SUM(gross) AS gross, SUM(fee) AS fee, SUM(net) AS net FROM document_payments GROUP BY document_id');
  const payments = new Map(paid.map((row) => [row.id, row]));
  const invoices = (await loadDocuments('invoice'))
    .filter((document) => (!from || document.issueDate >= from) && (!to || document.issueDate <= to))
    .sort((a, b) => a.issueDate.localeCompare(b.issueDate) || a.documentNumber.localeCompare(b.documentNumber));
  if (!invoices.length) throw new Error(language === 'en' ? 'No invoices in this period.' : 'Tidak ada invoice pada periode ini.');

  const isEnglish = language === 'en';
  const headings = isEnglish
    ? ['Invoice Number', 'Date', 'Due Date', 'Client Name', 'Company', 'Project', 'Description', 'Currency', 'Subtotal', 'Tax', 'Total', 'Status', 'Payment Method', 'Amount Paid', 'Fee', 'Amount Received']
    : ['Nomor Invoice', 'Tanggal', 'Jatuh Tempo', 'Nama Klien', 'Perusahaan', 'Proyek', 'Deskripsi', 'Mata Uang', 'Subtotal', 'Pajak', 'Total', 'Status', 'Metode Bayar', 'Dibayar', 'Biaya', 'Diterima'];
  const statuses = isEnglish ? { draft: 'Unpaid', approved: 'Unpaid', paid: 'Paid', cancelled: 'Cancelled' } : { draft: 'Belum lunas', approved: 'Belum lunas', paid: 'Lunas', cancelled: 'Batal' };

  const rows = invoices.map((document) => {
    const payment = payments.get(document.id);

    return [
      document.documentNumber, document.issueDate, document.dueDate, document.customerName, document.customerCompany, document.projectName,
      document.items.map((item) => item.description).join('; '), document.currency, document.subtotal, document.tax, document.total,
      statuses[document.status], document.paymentMethod, payment?.gross ?? '', payment?.fee ?? '', payment?.net ?? ''
    ];
  });
  const period = from || to ? `${from || 'awal'}_${to || 'akhir'}` : isEnglish ? 'all' : 'semua';

  return { path: await saveFile(`invoice_${period}.csv`, toCsv([headings, ...rows], language), 'csv'), count: invoices.length };
}
