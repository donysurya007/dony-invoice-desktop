<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import AppButton from './AppButton.svelte';
  import { getStatusClass, getStatusLabel } from '$lib/document-config';
  import { getAppDocumentLabel } from '$lib/i18n';
  import type { DocumentLanguage, DocumentRecord } from '$lib/types';
  import { findChild } from '$lib/utils/flow';
  import { formatCurrency, formatDocumentDate, toDateInputValue } from '$lib/utils/format';

  export let rows: DocumentRecord[];
  export let documents: DocumentRecord[];
  export let language: DocumentLanguage = 'id';
  export let manage = false;

  const dispatch = createEventDispatcher<{
    open: DocumentRecord;
    paid: DocumentRecord;
    next: DocumentRecord;
    duplicate: DocumentRecord;
    delete: DocumentRecord;
    send: DocumentRecord;
  }>();

  // Menu "Lainnya" tertutup saat pengguna mengklik di luarnya.
  function closeMenus(event: MouseEvent): void {
    for (const menu of table.querySelectorAll('details[open]')) {
      if (!menu.contains(event.target as Node)) menu.removeAttribute('open');
    }
  }

  let table: HTMLTableElement;

  const today = toDateInputValue(new Date());

  $: isEnglish = language === 'en';

  function nextLabel(document: DocumentRecord, all: DocumentRecord[], english: boolean): string {
    if (document.documentType === 'offer') {
      return findChild(all, document.id, 'invoice') ? (english ? 'Open invoice' : 'Buka invoice') : english ? 'Create invoice' : 'Buat invoice';
    }
    if (document.documentType === 'invoice') {
      return findChild(all, document.id, 'receipt') ? (english ? 'Open receipt' : 'Buka kwitansi') : english ? 'Create receipt' : 'Buat kwitansi';
    }

    return '';
  }

  // Klik di mana saja pada baris membuka dokumen; tombol di dalamnya tetap dengan aksinya sendiri.
  function openRow(event: MouseEvent, document: DocumentRecord): void {
    if (!(event.target as HTMLElement).closest('button, details')) dispatch('open', document);
  }

  // Template profesional tidak mencetak jatuh tempo, jadi tidak ditandai terlambat.
  function isOverdue(document: DocumentRecord): boolean {
    return document.documentType === 'invoice' && document.template === 'classic' && document.status === 'draft' && document.dueDate < today;
  }
</script>

<svelte:window on:click={closeMenus} />

<table class="doc-table" bind:this={table}>
  <thead>
    <tr>
      <th>{isEnglish ? 'Document' : 'Dokumen'}</th>
      <th>{isEnglish ? 'Client' : 'Klien'}</th>
      <th>Status</th>
      <th class="amount">{isEnglish ? 'Amount' : 'Nominal'}</th>
      <th class="actions"></th>
    </tr>
  </thead>
  <tbody>
    {#each rows as document (document.id)}
      <!-- Keyboard memakai tombol nomor dokumen di dalam baris. -->
      <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
      <tr class="row-link" on:click={(event) => openRow(event, document)}>
        <td>
          <button class="doc-link" type="button" on:click={() => dispatch('open', document)}>{document.documentNumber}</button>
          <span class="cell-sub">{getAppDocumentLabel(document.documentType, language)} · {formatDocumentDate(document.issueDate, language)}</span>
        </td>
        <td>
          {document.customerName || '-'}
          <span class="cell-sub">{document.projectName || document.customerCompany}</span>
        </td>
        <td>
          <span class="status-pill {getStatusClass(document.status)}">{getStatusLabel(document.status, document.documentType, language)}</span>
          {#if isOverdue(document)}
            <span class="cell-sub text-danger">{isEnglish ? 'Overdue' : 'Lewat jatuh tempo'}</span>
          {/if}
        </td>
        <td class="amount">{formatCurrency(document.total, document.currency)}</td>
        <td class="actions">
          <div class="button-row">
            {#if document.documentType === 'invoice' && document.status === 'draft'}
              <AppButton variant="secondary" on:click={() => dispatch('paid', document)}>{isEnglish ? 'Mark paid' : 'Tandai lunas'}</AppButton>
            {/if}
            {#if nextLabel(document, documents, isEnglish)}
              <AppButton variant="ghost" on:click={() => dispatch('next', document)}>{nextLabel(document, documents, isEnglish)}</AppButton>
            {/if}
            <AppButton variant="ghost" on:click={() => dispatch('send', document)}>{isEnglish ? 'Send' : 'Kirim'}</AppButton>
            {#if manage}
              <details class="row-menu">
                <summary aria-label={`${isEnglish ? 'More actions for' : 'Aksi lain untuk'} ${document.documentNumber}`}>⋯</summary>
                <div>
                  <AppButton variant="ghost" full on:click={() => dispatch('duplicate', document)}>{isEnglish ? 'Duplicate' : 'Salin'}</AppButton>
                  <AppButton variant="danger" full on:click={() => dispatch('delete', document)}>{isEnglish ? 'Delete' : 'Hapus'}</AppButton>
                </div>
              </details>
            {/if}
          </div>
        </td>
      </tr>
    {/each}
  </tbody>
</table>
