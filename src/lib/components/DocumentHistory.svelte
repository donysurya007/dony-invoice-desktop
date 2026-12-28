<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import AppButton from './AppButton.svelte';
  import DocumentTable from './DocumentTable.svelte';
  import { getAppDocumentLabel } from '$lib/i18n';
  import type { DocumentLanguage, DocumentRecord, DocumentType } from '$lib/types';

  export let documents: DocumentRecord[] = [];
  export let filter: DocumentType | 'all' = 'all';
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ create: DocumentType }>();
  const filters: (DocumentType | 'all')[] = ['all', 'invoice', 'offer', 'receipt'];
  let query = '';

  $: isEnglish = language === 'en';
  $: needle = query.trim().toLowerCase();
  $: rows = documents.filter(
    (document) =>
      (filter === 'all' || document.documentType === filter) &&
      [document.documentNumber, document.customerName, document.customerCompany, document.projectName].join(' ').toLowerCase().includes(needle)
  );
  $: createType = filter === 'all' ? 'invoice' : filter;
</script>

<div class="page">
  <div class="page-head">
    <h1>{isEnglish ? 'Documents' : 'Dokumen'}</h1>
    <AppButton on:click={() => dispatch('create', createType)}>{isEnglish ? 'New' : 'Buat'} {getAppDocumentLabel(createType, language).toLowerCase()}</AppButton>
  </div>

  <div class="page-head">
    <div class="segmented" role="group" aria-label={isEnglish ? 'Document type' : 'Jenis dokumen'}>
      {#each filters as value}
        <button type="button" class:active={filter === value} aria-pressed={filter === value} on:click={() => (filter = value)}>
          {value === 'all' ? (isEnglish ? 'All' : 'Semua') : getAppDocumentLabel(value, language)}
        </button>
      {/each}
    </div>
    <input type="search" style="max-width: 320px" bind:value={query} aria-label={isEnglish ? 'Search documents' : 'Cari dokumen'} placeholder={isEnglish ? 'Search number, client, project' : 'Cari nomor, klien, proyek'} />
  </div>

  <section class="panel">
    {#if rows.length === 0}
      <div class="empty-state">
        <strong>{needle ? (isEnglish ? 'No match' : 'Tidak ditemukan') : isEnglish ? 'No documents yet' : 'Belum ada dokumen'}</strong>
        <p>{needle ? (isEnglish ? 'Try another number or client name.' : 'Coba nomor atau nama klien lain.') : isEnglish ? 'Saved documents appear here.' : 'Dokumen yang disimpan tampil di sini.'}</p>
      </div>
    {:else}
      <DocumentTable {rows} {documents} {language} manage on:open on:paid on:next on:duplicate on:delete on:send />
    {/if}
  </section>
</div>
