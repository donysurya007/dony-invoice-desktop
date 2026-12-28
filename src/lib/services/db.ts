import Database from '@tauri-apps/plugin-sql';
import { documentConfigs, documentOrder } from '$lib/document-config';
import { defaultCompanySettings } from '$lib/constants';
import type { AttachmentRecord, PaymentRecord, ClientDraft, ClientRecord, CompanySettings, DashboardSummary, DocumentDraft, DocumentItem, DocumentLanguage, DocumentRecord, DocumentStatus, DocumentType, PaymentMethod } from '$lib/types';
import { calculateSubtotal, calculateTotal } from '$lib/utils/format';
import { createKey } from '$lib/utils/id';

const dbUrl = 'sqlite:dony_invoice.db';
const legacyDbUrl = 'sqlite:nadhi_invoice.db';

let dbPromise: Promise<Database> | null = null;
let legacyDbPromise: Promise<Database> | null = null;

function connect(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load(dbUrl);
  }

  return dbPromise;
}

function connectLegacy(): Promise<Database> {
  if (!legacyDbPromise) {
    legacyDbPromise = Database.load(legacyDbUrl);
  }

  return legacyDbPromise;
}

type SettingsRow = {
  value: string;
};

type SettingsMigrationRow = {
  key: string;
  value: string;
};

type LegacyCompanySettings = Partial<CompanySettings> & {
  defaultNote?: string;
};

type DocumentRow = {
  id: string;
  document_type: DocumentType;
  document_number: string;
  language?: DocumentLanguage | null;
  template?: string | null;
  currency?: string | null;
  project_code?: string | null;
  project_name?: string | null;
  source_id?: string | null;
  source_number?: string | null;
  repeat_every?: string | null;
  series_id?: string | null;
  issue_date: string;
  due_date: string;
  payment_method: PaymentMethod;
  client_id?: string | null;
  customer_name: string;
  customer_company?: string | null;
  customer_address?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  customer_detail: string;
  service_note: string;
  tax: number;
  subtotal: number;
  total: number;
  status: DocumentStatus;
  items_json: string;
  created_at: string;
  updated_at: string;
};

type ClientRow = {
  id: string;
  name: string;
  company_name?: string | null;
  detail: string;
  address: string;
  phone: string;
  email: string;
  created_at: string;
  updated_at: string;
};

type DocumentNumberRow = {
  document_number: string;
};

type CountRow = {
  total: number;
};

type TableRow = {
  name: string;
};

type ColumnRow = {
  name: string;
};

function parseItems(value: string): DocumentItem[] {
  try {
    const parsed = JSON.parse(value) as DocumentItem[];
    return parsed.map((item) => ({
      itemKey: item.itemKey || createKey(),
      description: item.description || '',
      note: item.note || '',
      quantity: Number(item.quantity) || 0,
      unit: item.unit === 'mandays' || item.unit === 'hrs' ? item.unit : 'qty',
      unitPrice: Number(item.unitPrice) || 0
    }));
  } catch {
    return [];
  }
}

function mapDocument(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    documentType: row.document_type,
    language: row.language === 'en' ? 'en' : 'id',
    template: row.template === 'modern' ? 'modern' : 'classic',
    currency: row.currency === 'AUD' || row.currency === 'USD' ? row.currency : 'IDR',
    projectCode: row.project_code || '',
    projectName: row.project_name || '',
    sourceId: row.source_id || '',
    sourceNumber: row.source_number || '',
    repeat: row.repeat_every === 'weekly' || row.repeat_every === 'monthly' ? row.repeat_every : '',
    seriesId: row.series_id || '',
    documentNumber: row.document_number,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    paymentMethod: row.payment_method,
    clientId: row.client_id || '',
    customerName: row.customer_name,
    customerCompany: row.customer_company || '',
    customerAddress: row.customer_address || '',
    customerPhone: row.customer_phone || '',
    customerEmail: row.customer_email || '',
    serviceNote: row.service_note,
    tax: Number(row.tax) || 0,
    items: parseItems(row.items_json),
    subtotal: Number(row.subtotal) || 0,
    total: Number(row.total) || 0,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapClient(row: ClientRow): ClientRecord {
  return {
    id: row.id,
    name: row.name,
    companyName: row.company_name || '',
    address: row.address,
    phone: row.phone,
    email: row.email,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function ensureDocumentColumns(db: Database): Promise<void> {
  const columns = await db.select<ColumnRow[]>('PRAGMA table_info(documents)');
  const names = new Set(columns.map((column) => column.name));

  if (!names.has('client_id')) {
    await db.execute("ALTER TABLE documents ADD COLUMN client_id TEXT NOT NULL DEFAULT ''");
  }

  if (!names.has('language')) {
    await db.execute("ALTER TABLE documents ADD COLUMN language TEXT NOT NULL DEFAULT 'id'");
  }

  if (!names.has('customer_company')) {
    await db.execute("ALTER TABLE documents ADD COLUMN customer_company TEXT NOT NULL DEFAULT ''");
  }

  if (!names.has('customer_address')) {
    await db.execute("ALTER TABLE documents ADD COLUMN customer_address TEXT NOT NULL DEFAULT ''");
  }

  if (!names.has('customer_phone')) {
    await db.execute("ALTER TABLE documents ADD COLUMN customer_phone TEXT NOT NULL DEFAULT ''");
  }

  if (!names.has('customer_email')) {
    await db.execute("ALTER TABLE documents ADD COLUMN customer_email TEXT NOT NULL DEFAULT ''");
  }

  const templateColumns = { template: 'classic', currency: 'IDR', project_code: '', project_name: '', source_id: '', source_number: '', repeat_every: '', series_id: '' };

  for (const [column, fallback] of Object.entries(templateColumns)) {
    if (!names.has(column)) {
      await db.execute(`ALTER TABLE documents ADD COLUMN ${column} TEXT NOT NULL DEFAULT '${fallback}'`);
    }
  }

  await db.execute('CREATE INDEX IF NOT EXISTS idx_documents_client_id ON documents(client_id)');
}

async function ensureClientColumns(db: Database): Promise<void> {
  const columns = await db.select<ColumnRow[]>('PRAGMA table_info(clients)');
  const names = new Set(columns.map((column) => column.name));

  if (!names.has('company_name')) {
    await db.execute("ALTER TABLE clients ADD COLUMN company_name TEXT NOT NULL DEFAULT ''");
  }
}

async function backfillDocumentRecipientContacts(db: Database): Promise<void> {
  await db.execute(`UPDATE documents
    SET customer_company = COALESCE(NULLIF(customer_company, ''), (SELECT company_name FROM clients WHERE clients.id = documents.client_id), '')
    WHERE client_id <> '' AND customer_company = ''`);

  await db.execute(`UPDATE documents
    SET customer_address = COALESCE((SELECT address FROM clients WHERE clients.id = documents.client_id), '')
    WHERE client_id <> '' AND customer_address = ''`);

  await db.execute(`UPDATE documents
    SET customer_phone = COALESCE((SELECT phone FROM clients WHERE clients.id = documents.client_id), '')
    WHERE client_id <> '' AND customer_phone = ''`);

  await db.execute(`UPDATE documents
    SET customer_email = COALESCE((SELECT email FROM clients WHERE clients.id = documents.client_id), '')
    WHERE client_id <> '' AND customer_email = ''`);
}

async function tableExists(db: Database, tableName: string): Promise<boolean> {
  const tables = await db.select<TableRow[]>("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?", [tableName]);

  return tables.length > 0;
}

async function migrateInvoices(): Promise<void> {
  const db = await connect();

  if (!(await tableExists(db, 'invoices'))) return;

  const rows = await db.select<CountRow[]>('SELECT COUNT(*) AS total FROM documents');
  const documentCount = Number(rows[0]?.total || 0);

  if (documentCount > 0) return;

  await db.execute(`INSERT OR IGNORE INTO documents(
    id, document_type, document_number, issue_date, due_date, payment_method, client_id, customer_name, customer_detail,
    service_note, tax, subtotal, total, status, items_json, created_at, updated_at
  ) SELECT
    id, 'invoice', invoice_number, issue_date, due_date, payment_method, '', customer_name, customer_detail,
    service_note, tax, subtotal, total, status, items_json, created_at, updated_at
  FROM invoices`);
}

async function getTableColumns(db: Database, tableName: string): Promise<string[]> {
  const columns = await db.select<ColumnRow[]>(`PRAGMA table_info(${tableName})`);

  return columns.map((column) => column.name);
}

async function migrateSettingsFromLegacy(currentDb: Database, legacyDb: Database): Promise<void> {
  if (!(await tableExists(legacyDb, 'settings'))) return;

  const rows = await legacyDb.select<SettingsMigrationRow[]>('SELECT key, value FROM settings');

  for (const row of rows) {
    await currentDb.execute('INSERT OR IGNORE INTO settings(key, value) VALUES(?, ?)', [row.key, row.value]);
  }
}

async function migrateClientsFromLegacy(currentDb: Database, legacyDb: Database): Promise<void> {
  if (!(await tableExists(legacyDb, 'clients'))) return;

  const rows = await legacyDb.select<ClientRow[]>('SELECT id, name, detail, address, phone, email, created_at, updated_at FROM clients');

  for (const row of rows) {
    await currentDb.execute(
      `INSERT OR IGNORE INTO clients(id, name, detail, address, phone, email, created_at, updated_at)
      VALUES(?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.name, row.detail, row.address, row.phone, row.email, row.created_at, row.updated_at]
    );
  }
}

async function migrateDocumentsFromLegacy(currentDb: Database, legacyDb: Database): Promise<void> {
  if (await tableExists(legacyDb, 'documents')) {
    const columns = await getTableColumns(legacyDb, 'documents');
    const clientColumn = columns.includes('client_id') ? 'client_id' : "'' AS client_id";
    const rows = await legacyDb.select<DocumentRow[]>(`SELECT
      id, document_type, document_number, issue_date, due_date, payment_method, ${clientColumn}, customer_name, customer_detail,
      service_note, tax, subtotal, total, status, items_json, created_at, updated_at
    FROM documents`);

    for (const row of rows) {
      await currentDb.execute(
        `INSERT OR IGNORE INTO documents(
          id, document_type, document_number, issue_date, due_date, payment_method, client_id, customer_name, customer_detail,
          service_note, tax, subtotal, total, status, items_json, created_at, updated_at
        ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          row.id,
          row.document_type,
          row.document_number,
          row.issue_date,
          row.due_date,
          row.payment_method,
          row.client_id || '',
          row.customer_name,
          row.customer_detail,
          row.service_note,
          row.tax,
          row.subtotal,
          row.total,
          row.status,
          row.items_json,
          row.created_at,
          row.updated_at
        ]
      );
    }
  }

  if (!(await tableExists(legacyDb, 'invoices'))) return;

  const rows = await legacyDb.select<DocumentRow[]>(`SELECT
    id, 'invoice' AS document_type, invoice_number AS document_number, issue_date, due_date, payment_method, '' AS client_id,
    customer_name, customer_detail, service_note, tax, subtotal, total, status, items_json, created_at, updated_at
  FROM invoices`);

  for (const row of rows) {
    await currentDb.execute(
      `INSERT OR IGNORE INTO documents(
        id, document_type, document_number, issue_date, due_date, payment_method, client_id, customer_name, customer_detail,
        service_note, tax, subtotal, total, status, items_json, created_at, updated_at
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        row.id,
        row.document_type,
        row.document_number,
        row.issue_date,
        row.due_date,
        row.payment_method,
        row.client_id || '',
        row.customer_name,
        row.customer_detail,
        row.service_note,
        row.tax,
        row.subtotal,
        row.total,
        row.status,
        row.items_json,
        row.created_at,
        row.updated_at
      ]
    );
  }
}

async function migrateLegacyDatabase(currentDb: Database): Promise<void> {
  const legacyDb = await connectLegacy();

  await migrateSettingsFromLegacy(currentDb, legacyDb);
  await migrateClientsFromLegacy(currentDb, legacyDb);
  await migrateDocumentsFromLegacy(currentDb, legacyDb);
}

export async function initDatabase(): Promise<void> {
  const db = await connect();

  await db.execute(`CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    document_type TEXT NOT NULL,
    document_number TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'id',
    issue_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    client_id TEXT NOT NULL DEFAULT '',
    customer_name TEXT NOT NULL,
    customer_company TEXT NOT NULL DEFAULT '',
    customer_address TEXT NOT NULL DEFAULT '',
    customer_phone TEXT NOT NULL DEFAULT '',
    customer_email TEXT NOT NULL DEFAULT '',
    customer_detail TEXT NOT NULL DEFAULT '',
    service_note TEXT NOT NULL,
    tax INTEGER NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    items_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(document_type, document_number)
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    company_name TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS document_payments (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    paid_date TEXT NOT NULL,
    method TEXT NOT NULL,
    currency TEXT NOT NULL,
    gross REAL NOT NULL,
    fee REAL NOT NULL DEFAULT 0,
    net REAL NOT NULL,
    transaction_id TEXT NOT NULL DEFAULT '',
    evidence TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS document_attachments (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    file_name TEXT NOT NULL,
    data_base64 TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`);

  await ensureDocumentColumns(db);
  await ensureClientColumns(db);
  await db.execute('CREATE INDEX IF NOT EXISTS idx_documents_created_at ON documents(created_at)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_documents_client_id ON documents(client_id)');
  await db.execute('CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(name)');

  await migrateLegacyDatabase(db);
  await migrateInvoices();
  await backfillDocumentRecipientContacts(db);

  const rows = await db.select<SettingsRow[]>('SELECT value FROM settings WHERE key = ?', ['company']);

  if (rows.length === 0) {
    await saveCompanySettings(defaultCompanySettings);
  }
}

export async function loadCompanySettings(): Promise<CompanySettings> {
  const db = await connect();
  const rows = await db.select<SettingsRow[]>('SELECT value FROM settings WHERE key = ?', ['company']);

  if (rows.length === 0) return defaultCompanySettings;

  try {
    const parsed = JSON.parse(rows[0].value) as LegacyCompanySettings;
    const legacyNote = parsed.defaultNote?.trim() || '';

    return {
      ...defaultCompanySettings,
      ...parsed,
      defaultNote: legacyNote,
      defaultOfferNote: parsed.defaultOfferNote || defaultCompanySettings.defaultOfferNote,
      defaultInvoiceNote: parsed.defaultInvoiceNote || legacyNote || defaultCompanySettings.defaultInvoiceNote,
      defaultReceiptNote: parsed.defaultReceiptNote || defaultCompanySettings.defaultReceiptNote,
      appLanguage: parsed.appLanguage === 'en' ? 'en' : 'id',
      defaultDocumentLanguage: parsed.defaultDocumentLanguage === 'en' ? 'en' : 'id',
      defaultOfferNoteEn: parsed.defaultOfferNoteEn || defaultCompanySettings.defaultOfferNoteEn,
      defaultInvoiceNoteEn: parsed.defaultInvoiceNoteEn || defaultCompanySettings.defaultInvoiceNoteEn,
      defaultReceiptNoteEn: parsed.defaultReceiptNoteEn || defaultCompanySettings.defaultReceiptNoteEn,
      offerColor: parsed.offerColor || defaultCompanySettings.offerColor,
      invoiceColor: parsed.invoiceColor || defaultCompanySettings.invoiceColor,
      receiptColor: parsed.receiptColor || defaultCompanySettings.receiptColor
    };
  } catch {
    return defaultCompanySettings;
  }
}

export async function saveCompanySettings(settings: CompanySettings): Promise<void> {
  const db = await connect();
  await db.execute('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    'company',
    JSON.stringify(settings)
  ]);
}

export async function loadClients(): Promise<ClientRecord[]> {
  const db = await connect();
  const rows = await db.select<ClientRow[]>('SELECT * FROM clients ORDER BY name ASC');

  return rows.map(mapClient);
}

export async function upsertClient(id: string | null, draft: ClientDraft): Promise<ClientRecord> {
  const db = await connect();
  const now = new Date().toISOString();
  const clientId = id || createKey();
  const name = draft.name.trim();
  const companyName = draft.companyName.trim();

  if (!name) {
    throw new Error('Nama klien wajib diisi.');
  }

  const current = await db.select<ClientRow[]>('SELECT * FROM clients WHERE id = ?', [clientId]);

  if (current.length === 0) {
    await db.execute(
      `INSERT INTO clients(id, name, company_name, detail, address, phone, email, created_at, updated_at)
      VALUES(?, ?, ?, '', ?, ?, ?, ?, ?)`,
      [clientId, name, companyName, draft.address.trim(), draft.phone.trim(), draft.email.trim(), now, now]
    );
  } else {
    await db.execute(
      `UPDATE clients SET name = ?, company_name = ?, address = ?, phone = ?, email = ?, updated_at = ? WHERE id = ?`,
      [name, companyName, draft.address.trim(), draft.phone.trim(), draft.email.trim(), now, clientId]
    );
  }

  const rows = await db.select<ClientRow[]>('SELECT * FROM clients WHERE id = ?', [clientId]);

  return mapClient(rows[0]);
}

export async function deleteClient(id: string): Promise<void> {
  const db = await connect();
  await db.execute('DELETE FROM clients WHERE id = ?', [id]);
  await db.execute("UPDATE documents SET client_id = '' WHERE client_id = ?", [id]);
}

export async function getNextDocumentNumber(documentType: DocumentType): Promise<string> {
  const db = await connect();
  const year = new Date().getFullYear();
  const prefix = documentConfigs[documentType].numberPrefix;
  const rows = await db.select<DocumentNumberRow[]>('SELECT document_number FROM documents WHERE document_type = ? AND document_number LIKE ?', [
    documentType,
    `${prefix}-%-DI-${year}`
  ]);
  const lastNumber = rows.reduce((max, row) => {
    const match = row.document_number.match(new RegExp(`^${prefix}-(\\d+)-DI-(\\d{4})$`));
    if (!match || Number(match[2]) !== year) return max;

    return Math.max(max, Number(match[1]));
  }, 0);

  return `${prefix}-${String(lastNumber + 1).padStart(3, '0')}-DI-${year}`;
}

// Format {INV|PNW|KWT}-{KODE}-{YYYYMMDD}-{urut}, urutan diulang per kode dan tanggal terbit.
export async function getNextProjectNumber(documentType: DocumentType, projectCode: string, issueDate: string): Promise<string> {
  const db = await connect();
  const prefix = `${documentConfigs[documentType].numberPrefix}-${projectCode}-${issueDate.replace(/-/g, '')}-`;
  const rows = await db.select<DocumentNumberRow[]>('SELECT document_number FROM documents WHERE document_type = ?', [documentType]);
  const lastNumber = rows.reduce((max, row) => {
    if (!row.document_number.startsWith(prefix)) return max;

    return Math.max(max, Number(row.document_number.slice(prefix.length)) || 0);
  }, 0);

  return `${prefix}${String(lastNumber + 1).padStart(3, '0')}`;
}

export async function loadDocuments(documentType?: DocumentType): Promise<DocumentRecord[]> {
  const db = await connect();

  if (documentType) {
    const rows = await db.select<DocumentRow[]>('SELECT * FROM documents WHERE document_type = ? ORDER BY created_at DESC', [documentType]);
    return rows.map(mapDocument);
  }

  const rows = await db.select<DocumentRow[]>('SELECT * FROM documents ORDER BY created_at DESC');

  return rows.map(mapDocument);
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await connect();
  await db.execute('DELETE FROM documents WHERE id = ?', [id]);
  await db.execute('DELETE FROM document_payments WHERE document_id = ?', [id]);
  await db.execute('DELETE FROM document_attachments WHERE document_id = ?', [id]);
}

export async function loadPayments(documentId: string): Promise<PaymentRecord[]> {
  const db = await connect();

  return db.select<PaymentRecord[]>(
    `SELECT id, document_id AS documentId, paid_date AS paidDate, method, currency, gross, fee, net, transaction_id AS transactionId
    FROM document_payments WHERE document_id = ? ORDER BY paid_date, created_at`,
    [documentId]
  );
}

export async function addPayment(payment: Omit<PaymentRecord, 'id' | 'net'>): Promise<void> {
  const db = await connect();

  if (payment.transactionId) {
    const used = await db.select<CountRow[]>('SELECT COUNT(*) AS total FROM document_payments WHERE transaction_id = ?', [payment.transactionId]);
    if (Number(used[0]?.total) > 0) throw new Error(`ID transaksi ${payment.transactionId} sudah tercatat.`);
  }

  // Dibulatkan ke sen agar selisih tidak menjadi 397.40000000000003.
  const net = Math.round((payment.gross - payment.fee) * 100) / 100;

  await db.execute(
    `INSERT INTO document_payments(id, document_id, paid_date, method, currency, gross, fee, net, transaction_id, evidence, created_at)
    VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
    [createKey(), payment.documentId, payment.paidDate, payment.method, payment.currency, payment.gross, payment.fee, net, payment.transactionId, new Date().toISOString()]
  );
}

export async function deletePayment(id: string): Promise<void> {
  const db = await connect();
  await db.execute('DELETE FROM document_payments WHERE id = ?', [id]);
}

export async function loadAttachments(documentId: string): Promise<AttachmentRecord[]> {
  const db = await connect();

  return db.select<AttachmentRecord[]>('SELECT id, document_id AS documentId, file_name AS fileName FROM document_attachments WHERE document_id = ? ORDER BY created_at', [documentId]);
}

// Isi file disimpan di database supaya ikut ter-backup bersama dokumennya.
export async function addAttachment(documentId: string, fileName: string, bytes: Uint8Array): Promise<void> {
  const db = await connect();
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }

  await db.execute('INSERT INTO document_attachments(id, document_id, file_name, data_base64, created_at) VALUES(?, ?, ?, ?, ?)', [createKey(), documentId, fileName, btoa(binary), new Date().toISOString()]);
}

export async function loadAttachmentData(id: string): Promise<Uint8Array> {
  const db = await connect();
  const rows = await db.select<{ data: string }[]>('SELECT data_base64 AS data FROM document_attachments WHERE id = ?', [id]);
  if (!rows[0]) throw new Error('Lampiran tidak ditemukan.');

  return Uint8Array.from(atob(rows[0].data), (char) => char.charCodeAt(0));
}

export async function deleteAttachment(id: string): Promise<void> {
  const db = await connect();
  await db.execute('DELETE FROM document_attachments WHERE id = ?', [id]);
}

export async function loadDashboardSummary(): Promise<DashboardSummary[]> {
  const documents = await loadDocuments();

  return documentOrder.map((documentType) => {
    const filtered = documents.filter((document) => document.documentType === documentType);

    return {
      documentType,
      label: documentConfigs[documentType].menuLabel,
      count: filtered.length,
      total: filtered.reduce((sum, document) => sum + document.total, 0)
    };
  });
}

export async function upsertDocument(id: string | null, draft: DocumentDraft, status: DocumentStatus): Promise<DocumentRecord> {
  const db = await connect();
  const now = new Date().toISOString();
  const subtotal = calculateSubtotal(draft.items);
  const total = calculateTotal(draft.items, draft.tax);
  const documentId = id || createKey();
  const existing = await db.select<DocumentRow[]>('SELECT * FROM documents WHERE document_type = ? AND document_number = ? AND id <> ?', [
    draft.documentType,
    draft.documentNumber,
    documentId
  ]);

  if (existing.length > 0) {
    throw new Error(`${documentConfigs[draft.documentType].numberInputLabel} sudah digunakan.`);
  }

  const current = await db.select<DocumentRow[]>('SELECT * FROM documents WHERE id = ?', [documentId]);

  if (current.length === 0) {
    await db.execute(
      `INSERT INTO documents(
        id, document_type, document_number, language, issue_date, due_date, payment_method, client_id, customer_name, customer_company, customer_address, customer_phone, customer_email, customer_detail, service_note,
        tax, subtotal, total, status, items_json, created_at, updated_at, template, currency, project_code, project_name, source_id, source_number, repeat_every, series_id
      ) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        documentId,
        draft.documentType,
        draft.documentNumber,
        draft.language,
        draft.issueDate,
        draft.dueDate,
        draft.paymentMethod,
        draft.clientId,
        draft.customerName,
        draft.customerCompany,
        draft.customerAddress,
        draft.customerPhone,
        draft.customerEmail,
        draft.serviceNote,
        draft.tax,
        subtotal,
        total,
        status,
        JSON.stringify(draft.items),
        now,
        now,
        draft.template,
        draft.currency,
        draft.projectCode,
        draft.projectName,
        draft.sourceId,
        draft.sourceNumber,
        draft.repeat,
        draft.seriesId
      ]
    );
  } else {
    await db.execute(
      `UPDATE documents SET
        document_type = ?, document_number = ?, language = ?, issue_date = ?, due_date = ?, payment_method = ?, client_id = ?, customer_name = ?, customer_company = ?, customer_address = ?, customer_phone = ?, customer_email = ?, customer_detail = '',
        service_note = ?, tax = ?, subtotal = ?, total = ?, status = ?, items_json = ?, updated_at = ?, template = ?, currency = ?, project_code = ?, project_name = ?, source_id = ?, source_number = ?, repeat_every = ?, series_id = ?
      WHERE id = ?`,
      [
        draft.documentType,
        draft.documentNumber,
        draft.language,
        draft.issueDate,
        draft.dueDate,
        draft.paymentMethod,
        draft.clientId,
        draft.customerName,
        draft.customerCompany,
        draft.customerAddress,
        draft.customerPhone,
        draft.customerEmail,
        draft.serviceNote,
        draft.tax,
        subtotal,
        total,
        status,
        JSON.stringify(draft.items),
        now,
        draft.template,
        draft.currency,
        draft.projectCode,
        draft.projectName,
        draft.sourceId,
        draft.sourceNumber,
        draft.repeat,
        draft.seriesId,
        documentId
      ]
    );
  }

  const rows = await db.select<DocumentRow[]>('SELECT * FROM documents WHERE id = ?', [documentId]);

  return mapDocument(rows[0]);
}
