<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import readXlsxFile from 'read-excel-file/browser';
  import writeXlsxFile from 'write-excel-file/browser';
  import AppButton from './AppButton.svelte';
  import { exportBackup, exportCsv, importInvoices, readBackup, restoreBackup, saveFile, splitDuplicates } from '$lib/services/data-transfer';
  import type { CompanySettings, DocumentLanguage } from '$lib/types';
  import { formatTotals, toDateInputValue } from '$lib/utils/format';
  import { buildInvoices, importFields, parseCsv, readHeader, type Cell, type ImportError, type ImportInvoice } from '$lib/utils/sales-file';

  export let company: CompanySettings;
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ changed: void; notify: { message: string; type: 'success' | 'error' | 'info' } }>();

  let busy = false;
  let from = '';
  let to = '';
  let restoreInput: HTMLInputElement;
  let salesInput: HTMLInputElement;

  let fileName = '';
  let preview: { fresh: ImportInvoice[]; duplicates: ImportInvoice[]; errors: ImportError[] } | null = null;

  $: isEnglish = language === 'en';
  $: totals = preview ? formatTotals(preview.fresh.map((invoice) => ({ currency: invoice.currency, total: invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, invoice.tax) }))) : '';

  const notify = (message: string, type: 'success' | 'error' | 'info' = 'success') => dispatch('notify', { message, type });

  async function run(task: () => Promise<void>): Promise<void> {
    if (busy) return;

    try {
      busy = true;
      await task();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== 'Dibatalkan') notify(message, 'error');
    } finally {
      busy = false;
    }
  }

  function takeFile(input: HTMLInputElement): File | undefined {
    const file = input.files?.[0];
    input.value = '';

    return file;
  }

  const backup = () =>
    run(async () => {
      const path = await exportBackup(`dony-invoice-backup-${toDateInputValue(new Date())}.json`);
      notify(`${isEnglish ? 'Backup saved:' : 'Backup tersimpan:'} ${path}`);
    });

  const restore = () =>
    run(async () => {
      const file = takeFile(restoreInput);
      if (!file) return;

      const data = readBackup(await file.text());
      const { documents, clients } = data.tables;
      const date = data.createdAt.slice(0, 10);
      const question = isEnglish
        ? `Replace ALL current data with the backup from ${date} (${documents.length} documents, ${clients.length} clients)? The current data is saved automatically first.`
        : `Ganti SEMUA data sekarang dengan backup tanggal ${date} (${documents.length} dokumen, ${clients.length} klien)? Data sekarang disimpan otomatis dulu.`;
      if (!window.confirm(question)) return;

      const saved = await restoreBackup(data);
      window.alert(`${isEnglish ? 'Data restored. The previous data was saved to:' : 'Data dipulihkan. Data sebelumnya disimpan di:'}\n${saved}`);
      window.location.reload();
    });

  const download = () =>
    run(async () => {
      const count = await exportCsv(from, to, language);
      notify(`${count.count} invoice ${isEnglish ? 'exported:' : 'diekspor:'} ${count.path}`);
    });

  // Sheet "Data" sengaja kosong agar baris contoh tidak ikut terimpor.
  const template = () =>
    run(async () => {
      const bold = (value: string) => ({ value, fontWeight: 'bold' as const });
      const headings = importFields.map((field) => bold(field[language]));
      const widths = importFields.map(() => ({ width: 18 }));
      const sample = (values: Record<string, string | number>) => importFields.map((field) => (values[field.key] === undefined ? null : { value: values[field.key] }));
      const paid = isEnglish ? 'Paid' : 'Lunas';
      const first = { number: 'INV-1001', date: '15/01/2026', client: isEnglish ? 'Sample Client' : 'Contoh Pelanggan', status: paid, currency: 'IDR' };
      const blob = await writeXlsxFile([
        { sheet: 'Data', data: [headings], columns: widths, stickyRowsCount: 1 },
        {
          sheet: isEnglish ? 'Example' : 'Contoh',
          data: [
            headings,
            sample({ ...first, description: isEnglish ? 'Sample product' : 'Contoh barang', quantity: 2, price: 50000 }),
            sample({ ...first, description: isEnglish ? 'Delivery' : 'Ongkos kirim', quantity: 1, price: 15000 })
          ],
          columns: widths
        },
        {
          sheet: isEnglish ? 'Instructions' : 'Petunjuk',
          data: [
            [bold(isEnglish ? 'Column' : 'Kolom'), bold(isEnglish ? 'Required' : 'Wajib'), bold(isEnglish ? 'How to fill' : 'Cara mengisi')],
            ...importFields.map((field) => [{ value: field[language] }, { value: field.required ? (isEnglish ? 'Yes' : 'Ya') : '' }, { value: isEnglish ? field.hintEn : field.hintId }]),
            [],
            [{ value: isEnglish ? 'Fill in the Data sheet, one row per item. Rows with the same invoice number become one invoice. Do not rename the column titles.' : 'Isi di sheet Data, satu baris per barang. Baris dengan nomor invoice sama digabung menjadi satu invoice. Judul kolom jangan diubah.' }]
          ],
          columns: [{ width: 18 }, { width: 8 }, { width: 60 }]
        }
      ]).toBlob();

      const path = await saveFile(isEnglish ? 'sales-template.xlsx' : 'format-impor-penjualan.xlsx', new Uint8Array(await blob.arrayBuffer()), 'xlsx');
      notify(`${isEnglish ? 'Template saved:' : 'Contoh format tersimpan:'} ${path}`);
    });

  async function readRows(file: File): Promise<Cell[][]> {
    if (/\.xlsx$/i.test(file.name)) {
      const sheets = (await readXlsxFile(file)) as { sheet: string; data: Cell[][] }[];

      return (sheets.find((sheet) => sheet.sheet === 'Data') ?? sheets[0])?.data ?? [];
    }
    if (!/\.csv$/i.test(file.name)) {
      throw new Error(isEnglish ? 'Use the .xlsx template (or CSV with the same column titles).' : 'Pakai contoh format .xlsx (atau CSV dengan judul kolom yang sama).');
    }

    const bytes = await file.arrayBuffer();
    try {
      return parseCsv(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    } catch {
      return parseCsv(new TextDecoder('windows-1252').decode(bytes));
    }
  }

  const chooseSales = () =>
    run(async () => {
      const file = takeFile(salesInput);
      if (!file) return;

      cancelImport();
      const rows = await readRows(file);
      const { mapping, unknown, missing } = readHeader(rows[0] ?? []);
      if (unknown.length || missing.length) {
        const names = missing.map((key) => importFields.find((field) => field.key === key)?.[language]);
        const details = [missing.length && `${isEnglish ? 'missing columns' : 'kolom belum ada'}: ${names.join(', ')}`, unknown.length && `${isEnglish ? 'unknown columns' : 'kolom tidak dikenal'}: ${unknown.slice(0, 5).join(', ')}`].filter(Boolean).join('; ');
        throw new Error(`${isEnglish ? 'The file does not match the template' : 'File tidak sesuai contoh format'} (${details}).`);
      }

      const { invoices, errors } = buildInvoices(rows, mapping, language);
      if (!invoices.length && !errors.length) throw new Error(isEnglish ? 'The Data sheet has no rows yet.' : 'Sheet Data masih kosong.');
      preview = { ...(await splitDuplicates(invoices)), errors };
      fileName = file.name;
    });

  const confirmImport = () =>
    run(async () => {
      if (!preview?.fresh.length) return;

      const result = await importInvoices(preview.fresh, company);
      cancelImport();
      dispatch('changed');
      notify(isEnglish ? `${result.invoices} invoices and ${result.clients} new clients imported.` : `${result.invoices} invoice dan ${result.clients} klien baru diimpor.`);
    });

  function cancelImport(): void {
    fileName = '';
    preview = null;
  }
</script>

<div class="settings-page data-tools">
  <section class="panel">
    <div class="panel-head"><h2>{isEnglish ? 'Backup and restore' : 'Backup dan pulihkan data'}</h2></div>
    <div class="panel-body">
      <p class="form-hint">{isEnglish ? 'One file with your settings, clients, documents, payments and attachments. Keep a copy outside this computer. It contains your business and client data.' : 'Satu file berisi pengaturan, klien, dokumen, pembayaran, dan lampiran. Simpan salinannya di luar komputer ini. File ini memuat data usaha dan klien Anda.'}</p>
      <div class="button-row">
        <AppButton disabled={busy} on:click={backup}>{isEnglish ? 'Back up data' : 'Backup data'}</AppButton>
        <AppButton variant="secondary" disabled={busy} on:click={() => restoreInput.click()}>{isEnglish ? 'Restore from backup' : 'Pulihkan data'}</AppButton>
        <input bind:this={restoreInput} type="file" accept=".json,application/json" hidden on:change={restore} />
      </div>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head"><h2>{isEnglish ? 'Export to CSV' : 'Ekspor CSV'}</h2></div>
    <div class="panel-body">
      <p class="form-hint">{isEnglish ? 'List of invoices that opens in Excel. Leave the dates empty to export everything.' : 'Daftar invoice yang bisa dibuka di Excel. Kosongkan tanggal untuk mengekspor semuanya.'}</p>
      <div class="form-grid two">
        <label><span>{isEnglish ? 'From' : 'Dari tanggal'}</span><input type="date" bind:value={from} /></label>
        <label><span>{isEnglish ? 'To' : 'Sampai tanggal'}</span><input type="date" bind:value={to} /></label>
      </div>
      <div class="button-row"><AppButton variant="secondary" disabled={busy} on:click={download}>{isEnglish ? 'Export CSV' : 'Ekspor CSV'}</AppButton></div>
    </div>
  </section>

  <section class="panel">
    <div class="panel-head"><h2>{isEnglish ? 'Import sales data' : 'Impor data penjualan'}</h2></div>
    <div class="panel-body">
      <p class="form-hint">{isEnglish ? '1. Download the template. 2. Fill in the Data sheet. 3. Choose the file and check the summary before importing.' : '1. Unduh contoh format. 2. Isi di sheet Data. 3. Pilih file, lalu periksa ringkasannya sebelum mengimpor.'}</p>
      <div class="button-row">
        <AppButton variant="secondary" disabled={busy} on:click={template}>{isEnglish ? '1. Download template' : '1. Unduh contoh format'}</AppButton>
        <AppButton variant="secondary" disabled={busy} on:click={() => salesInput.click()}>{isEnglish ? '3. Choose file' : '3. Pilih file'}</AppButton>
        <input bind:this={salesInput} type="file" accept=".xlsx,.csv" hidden on:change={chooseSales} />
      </div>

      {#if preview}
        <div class="import-preview" aria-live="polite">
          <span class="form-hint">{fileName}</span>
          <strong>{preview.fresh.length} {isEnglish ? 'invoices ready' : 'invoice siap diimpor'}{totals && preview.fresh.length ? ` · ${totals}` : ''}</strong>
          {#if preview.fresh.length}
            <table class="doc-table">
              <thead><tr><th>{isEnglish ? 'Date' : 'Tanggal'}</th><th>{isEnglish ? 'Number' : 'Nomor'}</th><th>{isEnglish ? 'Client' : 'Klien'}</th><th>Status</th><th class="amount">Total</th></tr></thead>
              <tbody>
                {#each preview.fresh.slice(0, 5) as invoice}
                  <tr>
                    <td>{invoice.issueDate}</td>
                    <td>{invoice.number || (isEnglish ? 'automatic' : 'otomatis')}</td>
                    <td>{invoice.client.name}</td>
                    <td>{invoice.status === 'paid' ? (isEnglish ? 'Paid' : 'Lunas') : invoice.status === 'cancelled' ? (isEnglish ? 'Cancelled' : 'Batal') : isEnglish ? 'Unpaid' : 'Belum lunas'}</td>
                    <td class="amount">{formatTotals([{ currency: invoice.currency, total: invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, invoice.tax) }])}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
            {#if preview.fresh.length > 5}<p class="form-hint">{isEnglish ? `and ${preview.fresh.length - 5} more` : `dan ${preview.fresh.length - 5} lainnya`}</p>{/if}
          {/if}
          {#if preview.duplicates.length}
            <p class="form-hint">{preview.duplicates.length} {isEnglish ? 'skipped, the number already exists:' : 'dilewati karena nomornya sudah ada:'} {preview.duplicates.slice(0, 8).map((invoice) => invoice.number).join(', ')}{preview.duplicates.length > 8 ? ', …' : ''}</p>
          {/if}
          {#if preview.errors.length}
            <div class="text-danger">{preview.errors.length} {isEnglish ? 'rows have problems. Their invoices are not imported.' : 'baris bermasalah. Invoice-nya tidak diimpor.'}</div>
            <ul class="form-hint">
              {#each preview.errors.slice(0, 8) as error}<li>{isEnglish ? 'Row' : 'Baris'} {error.row}: {error.message}</li>{/each}
            </ul>
          {/if}
          <div class="button-row">
            <AppButton disabled={busy || !preview.fresh.length} on:click={confirmImport}>{isEnglish ? 'Import' : 'Impor'} {preview.fresh.length} invoice</AppButton>
            <AppButton variant="ghost" on:click={cancelImport}>{isEnglish ? 'Cancel' : 'Batal'}</AppButton>
          </div>
        </div>
      {/if}
    </div>
  </section>
</div>
