<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import AppButton from './AppButton.svelte';
  import DocumentTable from './DocumentTable.svelte';
  import type { Currency, DocumentLanguage, DocumentRecord, DocumentType } from '$lib/types';
  import { formatCurrency, formatDocumentDate, toDateInputValue } from '$lib/utils/format';
  import { changePercent, getHighlights, getInsights, type MonthPoint, type Period } from '$lib/utils/insights';
  import { getRecurringSeries, type RecurringSeries } from '$lib/utils/recurring';

  export let documents: DocumentRecord[] = [];
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ create: DocumentType; open: DocumentRecord; repeat: RecurringSeries; stop: RecurringSeries }>();

  const today = toDateInputValue(new Date());

  let period: Period = '6';
  let currency: Currency = 'IDR';
  let hovered = -1;

  // Klik baris menampilkan invoice terakhir, yaitu yang akan disalin.
  function openRow(event: MouseEvent, document: DocumentRecord): void {
    if (!(event.target as HTMLElement).closest('button')) dispatch('open', document);
  }

  $: isEnglish = language === 'en';
  $: invoices = documents.filter((document) => document.documentType === 'invoice');
  $: unpaid = invoices.filter((document) => document.status === 'draft');
  $: recurring = getRecurringSeries(documents);
  $: currencies = [...new Set(documents.map((document) => document.currency))];
  $: if (currencies.length && !currencies.includes(currency)) currency = currencies[0];
  $: data = getInsights(documents, currency, period, language);
  $: highlights = getHighlights(data, currency, language);
  $: change = changePercent(data);
  $: peak = niceCeil(Math.max(...data.months.map((month) => month.paid + month.unpaid)));
  $: topClient = Math.max(1, ...data.clients.map((client) => client.total));
  $: periods = [
    { value: '6' as const, label: isEnglish ? '6 months' : '6 bulan' },
    { value: '12' as const, label: isEnglish ? '12 months' : '12 bulan' },
    { value: 'year' as const, label: isEnglish ? 'This year' : 'Tahun ini' }
  ];

  function niceCeil(value: number): number {
    if (value <= 0) return 1;
    const unit = 10 ** Math.floor(Math.log10(value));

    return [1, 2, 2.5, 5, 10].map((step) => step * unit).find((step) => step >= value) || value;
  }

  function compact(value: number, lang: DocumentLanguage): string {
    return new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'id-ID', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
  }

  function percentOf(value: number, max: number): number {
    return (value / max) * 100;
  }

  function describe(month: MonthPoint): string {
    return `${month.fullLabel}: ${isEnglish ? 'paid' : 'lunas'} ${formatCurrency(month.paid, currency)}, ${isEnglish ? 'unpaid' : 'belum'} ${formatCurrency(month.unpaid, currency)}`;
  }
</script>

<div class="page dashboard">
  <div class="page-head">
    <h1>{isEnglish ? 'Home' : 'Beranda'}</h1>
    <div class="button-row">
      <AppButton variant="ghost" on:click={() => dispatch('create', 'offer')}>{isEnglish ? 'New quotation' : 'Buat penawaran'}</AppButton>
      <AppButton on:click={() => dispatch('create', 'invoice')}>{isEnglish ? 'New invoice' : 'Buat invoice'}</AppButton>
    </div>
  </div>

  <div class="button-row">
    <div class="segmented" role="group" aria-label={isEnglish ? 'Period' : 'Periode'}>
      {#each periods as item}
        <button type="button" class:active={period === item.value} aria-pressed={period === item.value} on:click={() => (period = item.value)}>{item.label}</button>
      {/each}
    </div>
    {#if currencies.length > 1}
      <div class="segmented" role="group" aria-label={isEnglish ? 'Currency' : 'Mata uang'}>
        {#each currencies as item}
          <button type="button" class:active={currency === item} aria-pressed={currency === item} on:click={() => (currency = item)}>{item}</button>
        {/each}
      </div>
    {/if}
  </div>

  <div class="stat-grid">
    <div>
      <span>{isEnglish ? 'Unpaid, all time' : 'Belum dibayar, semua'} ({data.outstandingCount})</span>
      <strong>{formatCurrency(data.outstanding, currency)}</strong>
    </div>
    <div>
      <span>{isEnglish ? 'Invoiced' : 'Total tagihan'} ({data.count})</span>
      <strong>{formatCurrency(data.invoiced, currency)}</strong>
      {#if change !== null}
        <span class:text-danger={change < 0}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% {isEnglish ? 'vs previous' : 'dari periode lalu'}</span>
      {/if}
    </div>
    <div>
      <span>{isEnglish ? 'Paid' : 'Sudah lunas'}</span>
      <strong>{formatCurrency(data.paid, currency)}</strong>
    </div>
    <div>
      <span>{isEnglish ? 'Average invoice' : 'Rata-rata invoice'}</span>
      <strong>{formatCurrency(data.average, currency)}</strong>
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
            <!-- Keyboard memakai tombol nama klien di dalam baris. -->
            <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions -->
            <tr class="row-link" on:click={(event) => openRow(event, series.latest)}>
              <td>
                <button class="doc-link" type="button" on:click={() => dispatch('open', series.latest)}>{series.latest.customerName}</button>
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
                  <AppButton variant="ghost" on:click={() => dispatch('open', series.latest)}>{isEnglish ? 'View last' : 'Lihat terakhir'}</AppButton>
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
      <DocumentTable rows={unpaid} {documents} {language} on:open on:paid on:next on:send />
    {/if}
  </section>

  <div class="insight-grid">
    <section class="panel">
      <div class="panel-head">
        <h2>{isEnglish ? 'Invoiced per month' : 'Tagihan per bulan'}</h2>
        <div class="legend">
          <span><i class="paid"></i>{isEnglish ? 'Paid' : 'Lunas'}</span>
          <span><i class="unpaid"></i>{isEnglish ? 'Unpaid' : 'Belum dibayar'}</span>
        </div>
      </div>
      <div class="panel-body">
        <div class="column-chart">
          <div class="y-axis" aria-hidden="true">
            <span>{compact(peak, language)}</span>
            <span>{compact(peak / 2, language)}</span>
            <span>0</span>
          </div>
          <div class="columns">
            {#each data.months as month, index (month.key)}
              <button type="button" class="column" aria-label={describe(month)} on:mouseenter={() => (hovered = index)} on:mouseleave={() => (hovered = -1)} on:focus={() => (hovered = index)} on:blur={() => (hovered = -1)}>
                <span class="plot">
                  {#if month.unpaid}<span class="bar unpaid" style={`height: ${percentOf(month.unpaid, peak)}%`}></span>{/if}
                  {#if month.paid}<span class="bar paid" style={`height: ${percentOf(month.paid, peak)}%`}></span>{/if}
                </span>
                <span class="x-label">{month.label}</span>
                {#if hovered === index}
                  <span class="tooltip" class:align-end={index > data.months.length / 2}>
                    <strong>{month.fullLabel}</strong>
                    <span><i class="paid"></i>{formatCurrency(month.paid, currency)}</span>
                    <span><i class="unpaid"></i>{formatCurrency(month.unpaid, currency)}</span>
                  </span>
                {/if}
              </button>
            {/each}
          </div>
        </div>

        <details>
          <summary>{isEnglish ? 'Show as table' : 'Lihat sebagai tabel'}</summary>
          <table class="doc-table">
            <thead>
              <tr>
                <th>{isEnglish ? 'Month' : 'Bulan'}</th>
                <th class="amount">{isEnglish ? 'Paid' : 'Lunas'}</th>
                <th class="amount">{isEnglish ? 'Unpaid' : 'Belum dibayar'}</th>
              </tr>
            </thead>
            <tbody>
              {#each data.months as month (month.key)}
                <tr>
                  <td>{month.label}</td>
                  <td class="amount">{formatCurrency(month.paid, currency)}</td>
                  <td class="amount">{formatCurrency(month.unpaid, currency)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </details>
      </div>
    </section>

    <div class="insight-side">
      <section class="panel">
        <div class="panel-head">
          <h2>{isEnglish ? 'Key points' : 'Yang perlu diketahui'}</h2>
        </div>
        <ul class="highlights">
          {#each highlights as line}
            <li>{line}</li>
          {/each}
        </ul>
      </section>
      {#if data.clients.length}
        <section class="panel">
          <div class="panel-head">
            <h2>{isEnglish ? 'Largest clients' : 'Klien terbesar'}</h2>
          </div>
          <ul class="rank">
            {#each data.clients as client (client.name)}
              <li>
                <span class="rank-name" title={client.name}>{client.name}</span>
                <span class="rank-track"><span style={`width: ${percentOf(client.total, topClient)}%`}></span></span>
                <span class="rank-value">{formatCurrency(client.total, currency)}<small>{Math.round(client.share * 100)}%</small></span>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  </div>
</div>

<style>
  .paid { background: #2a78d6; }
  .unpaid { background: #eb6834; }
  .insight-grid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 20px; align-items: start; }
  .insight-side { display: grid; gap: 20px; }
  @media (max-width: 1320px) { .insight-grid { grid-template-columns: minmax(0, 1fr); } }
  .stat-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
  .stat-grid > div { border: 1px solid var(--line); border-radius: var(--radius); background: var(--surface); padding: 12px 16px; }
  .stat-grid span { display: block; color: var(--muted); font-size: 12px; font-weight: 600; }
  .stat-grid strong { display: block; color: var(--navy); font-size: 22px; font-variant-numeric: tabular-nums; }
  .highlights { display: grid; gap: 8px; margin: 0; padding: 16px 16px 16px 32px; line-height: 1.5; }
  .legend { display: flex; gap: 16px; color: var(--muted); font-size: 12px; }
  .legend span, .tooltip span { display: flex; align-items: center; gap: 6px; }
  i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; }
  .column-chart { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 8px; }
  .y-axis { display: flex; flex-direction: column; justify-content: space-between; height: 220px; color: var(--muted); font-size: 11px; text-align: right; font-variant-numeric: tabular-nums; }
  .y-axis span { line-height: 1; }
  .columns { display: flex; }
  .column { position: relative; flex: 1; min-width: 0; border: 0; background: none; padding: 0; }
  .column:hover, .column:focus-visible { background: var(--subtle); }
  .plot { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 2px; height: 220px; border-bottom: 1px solid var(--line); }
  .bar { width: min(32px, 60%); min-height: 2px; }
  .bar:first-child { border-radius: 4px 4px 0 0; }
  .x-label { display: block; padding-top: 6px; color: var(--muted); font-size: 11px; white-space: nowrap; }
  .tooltip { position: absolute; z-index: 2; top: 8px; left: 50%; display: grid; gap: 4px; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; padding: 8px 12px; box-shadow: 0 4px 12px rgba(20, 35, 44, 0.12); font-size: 12px; text-align: left; white-space: nowrap; pointer-events: none; }
  .tooltip.align-end { right: 50%; left: auto; }
  .rank { display: grid; gap: 12px; margin: 0; padding: 16px; list-style: none; }
  .rank li { display: grid; grid-template-columns: minmax(0, 140px) minmax(0, 1fr) 160px; align-items: center; gap: 12px; }
  .rank-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rank-track span { display: block; height: 12px; min-width: 2px; border-radius: 0 4px 4px 0; background: #2a78d6; }
  .rank-value { text-align: right; font-variant-numeric: tabular-nums; }
  .rank-value small { display: inline-block; width: 40px; color: var(--muted); }
</style>
