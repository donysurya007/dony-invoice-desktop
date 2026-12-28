<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import AppButton from './AppButton.svelte';
  import DocumentTable from './DocumentTable.svelte';
  import type { DocumentLanguage, DocumentRecord, DocumentType } from '$lib/types';
  import { formatCurrency, formatDocumentDate, formatTotals, toDateInputValue } from '$lib/utils/format';
  import { getRecurringSeries, type RecurringSeries } from '$lib/utils/recurring';

  export let documents: DocumentRecord[] = [];
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ create: DocumentType; repeat: RecurringSeries; stop: RecurringSeries }>();

  const today = toDateInputValue(new Date());

  $: isEnglish = language === 'en';
  $: invoices = documents.filter((document) => document.documentType === 'invoice');
  $: unpaid = invoices.filter((document) => document.status === 'draft');
  $: paid = invoices.filter((document) => document.status === 'paid');
  $: recurring = getRecurringSeries(documents);
  $: recent = [...documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
</script>

<div class="page">
  <div class="page-head">
    <h1>{isEnglish ? 'Home' : 'Beranda'}</h1>
    <div class="button-row">
      <AppButton variant="ghost" on:click={() => dispatch('create', 'offer')}>{isEnglish ? 'New quotation' : 'Buat penawaran'}</AppButton>
      <AppButton on:click={() => dispatch('create', 'invoice')}>{isEnglish ? 'New invoice' : 'Buat invoice'}</AppButton>
    </div>
  </div>

  <div class="stats">
    <div>
      <span>{isEnglish ? 'Waiting for payment' : 'Belum dibayar'} ({unpaid.length})</span>
      <strong>{formatTotals(unpaid)}</strong>
    </div>
    <div>
      <span>{isEnglish ? 'Paid' : 'Sudah lunas'} ({paid.length})</span>
      <strong>{formatTotals(paid)}</strong>
    </div>
  </div>

  {#if recurring.length > 0}
    <section class="panel">
      <div class="panel-head">
        <h2>{isEnglish ? 'Recurring invoices' : 'Tagihan berulang'}</h2>
      </div>
      <table class="doc-table">
        <thead>
          <tr>
            <th>{isEnglish ? 'Client' : 'Klien'}</th>
            <th>{isEnglish ? 'Repeats' : 'Periode'}</th>
            <th>{isEnglish ? 'Next invoice' : 'Tagihan berikutnya'}</th>
            <th class="amount">{isEnglish ? 'Amount' : 'Nominal'}</th>
            <th class="actions"></th>
          </tr>
        </thead>
        <tbody>
          {#each recurring as series (series.seriesId)}
            <tr>
              <td>
                {series.latest.customerName}
                <span class="cell-sub">{series.latest.items[0]?.description || ''}</span>
              </td>
              <td>{series.latest.repeat === 'weekly' ? (isEnglish ? 'Weekly' : 'Mingguan') : isEnglish ? 'Monthly' : 'Bulanan'}</td>
              <td>
                {formatDocumentDate(series.nextDate, language)}
                {#if series.nextDate <= today}
                  <span class="cell-sub text-danger">{isEnglish ? 'Due now' : 'Sudah waktunya ditagih'}</span>
                {/if}
              </td>
              <td class="amount">{formatCurrency(series.latest.total, series.latest.currency)}</td>
              <td class="actions">
                <div class="button-row">
                  <AppButton variant="secondary" on:click={() => dispatch('repeat', series)}>{isEnglish ? 'Create invoice' : 'Buat invoice'}</AppButton>
                  <AppButton variant="ghost" on:click={() => dispatch('stop', series)}>{isEnglish ? 'Stop' : 'Hentikan'}</AppButton>
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </section>
  {/if}

  <section class="panel">
    <div class="panel-head">
      <h2>{isEnglish ? 'Unpaid invoices' : 'Invoice yang belum dibayar'}</h2>
    </div>
    {#if unpaid.length === 0}
      <div class="empty-state">
        <strong>{isEnglish ? 'Nothing to collect' : 'Tidak ada tagihan tertunda'}</strong>
        <p>{isEnglish ? 'A client asked for an invoice? Create it directly, no quotation needed.' : 'Klien minta invoice? Buat langsung, tanpa penawaran.'}</p>
      </div>
    {:else}
      <DocumentTable rows={unpaid} {documents} {language} on:open on:paid on:next />
    {/if}
  </section>

  {#if recent.length > 0}
    <section class="panel">
      <div class="panel-head">
        <h2>{isEnglish ? 'Recently changed' : 'Terakhir diubah'}</h2>
      </div>
      <DocumentTable rows={recent} {documents} {language} on:open on:paid on:next />
    </section>
  {/if}
</div>
