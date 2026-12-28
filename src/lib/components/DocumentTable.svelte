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
  }>();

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

  // Template profesional tidak mencetak jatuh tempo, jadi tidak ditandai terlambat.
  function isOverdue(document: DocumentRecord): boolean {
    return document.documentType === 'invoice' && document.template === 'classic' && document.status === 'draft' && document.dueDate < today;
  }
</script>

<table class="doc-table">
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
      <tr>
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
            {#if manage}
              <AppButton variant="ghost" on:click={() => dispatch('duplicate', document)}>{isEnglish ? 'Duplicate' : 'Salin'}</AppButton>
              <AppButton variant="danger" on:click={() => dispatch('delete', document)}>{isEnglish ? 'Delete' : 'Hapus'}</AppButton>
            {/if}
          </div>
        </td>
      </tr>
    {/each}
  </tbody>
</table>
