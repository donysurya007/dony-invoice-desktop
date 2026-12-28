<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import AppButton from './AppButton.svelte';
  import { addAttachment, addPayment, deleteAttachment, deletePayment, loadAttachmentData, loadAttachments, loadPayments } from '$lib/services/db';
  import type { AttachmentRecord, DocumentLanguage, DocumentRecord, PaymentRecord } from '$lib/types';
  import { formatCurrency, formatDocumentDate, toDateInputValue } from '$lib/utils/format';

  // Data yang sudah tersimpan: pembayaran (khusus invoice) dan lampiran PDF.
  export let document: DocumentRecord;
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ paid: void; error: string }>();
  const maxBytes = 10 * 1024 * 1024;

  let payments: PaymentRecord[] = [];
  let attachments: AttachmentRecord[] = [];
  let paidDate = toDateInputValue(new Date());
  let gross: number | null = document.total;
  let fee: number | null = 0;
  let transactionId = '';
  let busy = false;
  let fileInput: HTMLInputElement;

  $: isEnglish = language === 'en';
  $: money = (value: number) => formatCurrency(value, document.currency);

  async function run(task: () => Promise<void>): Promise<void> {
    if (busy) return;

    try {
      busy = true;
      await task();
    } catch (error) {
      dispatch('error', error instanceof Error ? error.message : String(error));
    } finally {
      busy = false;
    }
  }

  async function refresh(): Promise<void> {
    payments = await loadPayments(document.id);
    attachments = await loadAttachments(document.id);
  }

  function savePayment(): Promise<void> {
    return run(async () => {
      const amount = Number(gross) || 0;
      const cost = Number(fee) || 0;
      if (!paidDate || amount <= 0 || cost < 0 || cost > amount) {
        throw new Error(isEnglish ? 'Enter a date, an amount above 0, and a fee no larger than the amount.' : 'Isi tanggal, jumlah di atas 0, dan biaya yang tidak melebihi jumlah.');
      }

      await addPayment({ documentId: document.id, paidDate, method: document.paymentMethod, currency: document.currency, gross: amount, fee: cost, transactionId: transactionId.trim() });
      transactionId = '';
      fee = 0;
      await refresh();
      if (document.status !== 'paid' && payments.reduce((sum, payment) => sum + payment.gross, 0) >= document.total) dispatch('paid');
    });
  }

  function removePayment(payment: PaymentRecord): Promise<void> {
    return run(async () => {
      const question = isEnglish ? 'Delete this payment record? The invoice status does not change.' : 'Hapus catatan pembayaran ini? Status invoice tidak berubah.';
      if (!window.confirm(question)) return;

      await deletePayment(payment.id);
      await refresh();
    });
  }

  function attach(): Promise<void> {
    return run(async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (!file) return;
      if (!file.name.toLowerCase().endsWith('.pdf')) throw new Error(isEnglish ? 'Only PDF files can be attached.' : 'Hanya file PDF yang bisa dilampirkan.');
      if (file.size > maxBytes) throw new Error(isEnglish ? 'The file is larger than 10 MB.' : 'Ukuran file melebihi 10 MB.');

      await addAttachment(document.id, file.name, new Uint8Array(await file.arrayBuffer()));
      await refresh();
    });
  }

  function open(attachment: AttachmentRecord): Promise<void> {
    return run(async () => {
      const bytes = await loadAttachmentData(attachment.id);
      await invoke('open_attachment', { fileName: attachment.fileName, bytes: Array.from(bytes) });
    });
  }

  function removeAttachment(attachment: AttachmentRecord): Promise<void> {
    return run(async () => {
      if (!window.confirm(`${isEnglish ? 'Remove attachment' : 'Hapus lampiran'} ${attachment.fileName}?`)) return;

      await deleteAttachment(attachment.id);
      await refresh();
    });
  }

  onMount(() => void run(refresh));
</script>

{#if document.documentType === 'invoice'}
  <section class="panel">
    <div class="panel-head"><h2>{isEnglish ? 'Payments' : 'Pembayaran'}</h2></div>
    <div class="panel-body">
      {#each payments as payment (payment.id)}
        <div class="record-row">
          <div>
            <strong>{formatDocumentDate(payment.paidDate, language)} · {payment.method}</strong>
            <span>{isEnglish ? 'Paid' : 'Dibayar'} {money(payment.gross)} · {isEnglish ? 'fee' : 'biaya'} {money(payment.fee)} · {isEnglish ? 'received' : 'diterima'} {money(payment.net)}</span>
            {#if payment.transactionId}<span>ID {payment.transactionId}</span>{/if}
          </div>
          <AppButton variant="ghost" on:click={() => removePayment(payment)}>{isEnglish ? 'Delete' : 'Hapus'}</AppButton>
        </div>
      {:else}
        <p class="form-hint">{isEnglish ? 'No payment recorded yet.' : 'Belum ada pembayaran tercatat.'}</p>
      {/each}

      <details>
        <summary>{isEnglish ? 'Record a payment' : 'Catat pembayaran'}</summary>
        <form class="form-grid two" on:submit|preventDefault={savePayment}>
          <label><span>{isEnglish ? 'Date received' : 'Tanggal diterima'}</span><input type="date" bind:value={paidDate} /></label>
          <label><span>{isEnglish ? 'Transaction ID (optional)' : 'ID transaksi (opsional)'}</span><input bind:value={transactionId} /></label>
          <label><span>{isEnglish ? 'Amount paid' : 'Jumlah dibayar'} ({document.currency})</span><input type="number" min="0" step="0.01" bind:value={gross} /></label>
          <label><span>{isEnglish ? 'Fee' : 'Biaya'} ({document.currency})</span><input type="number" min="0" step="0.01" bind:value={fee} /></label>
          <div class="full-field button-row dialog-actions">
            <AppButton type="submit" variant="secondary" disabled={busy}>{isEnglish ? 'Save payment' : 'Simpan pembayaran'}</AppButton>
          </div>
        </form>
      </details>
    </div>
  </section>
{/if}

<section class="panel">
  <div class="panel-head">
    <h2>{isEnglish ? 'Attachments' : 'Lampiran'}</h2>
    <AppButton variant="secondary" disabled={busy} on:click={() => fileInput.click()}>{isEnglish ? 'Attach PDF' : 'Lampirkan PDF'}</AppButton>
    <input bind:this={fileInput} type="file" accept="application/pdf,.pdf" hidden on:change={attach} />
  </div>
  <div class="panel-body">
    {#each attachments as attachment (attachment.id)}
      <div class="record-row">
        <div><strong>{attachment.fileName}</strong></div>
        <div class="button-row">
          <AppButton variant="ghost" disabled={busy} on:click={() => open(attachment)}>{isEnglish ? 'Open' : 'Buka'}</AppButton>
          <AppButton variant="ghost" disabled={busy} on:click={() => removeAttachment(attachment)}>{isEnglish ? 'Remove' : 'Hapus'}</AppButton>
        </div>
      </div>
    {:else}
      <p class="form-hint">{isEnglish ? 'No file attached.' : 'Belum ada file terlampir.'}</p>
    {/each}
  </div>
</section>
