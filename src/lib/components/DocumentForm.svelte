<script lang="ts">
  import { createEventDispatcher } from 'svelte';
  import AppButton from './AppButton.svelte';
  import RichTextEditor from './RichTextEditor.svelte';
  import { getDocumentConfig, getDocumentText, getPaymentMethodLabel } from '$lib/document-config';
  import { createEmptyItem } from '$lib/constants';
  import type { ClientRecord, DocumentDraft, DocumentItemUnit, DocumentLanguage, PaymentMethod } from '$lib/types';
  import { calculateTotal, formatCurrency } from '$lib/utils/format';

  export let draft: DocumentDraft;
  export let clients: ClientRecord[] = [];
  export let appLanguage: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ renumber: void; client: void }>();

  const paymentMethods: PaymentMethod[] = ['Bank Transfer', 'PayPal', 'Tunai', 'QRIS', 'E-Wallet'];
  const unitLabels: Record<DocumentItemUnit, string> = { qty: 'Qty', hrs: 'Hrs', mandays: 'Mandays' };

  $: isEnglish = appLanguage === 'en';
  $: config = getDocumentConfig(draft.documentType, appLanguage);
  $: text = getDocumentText(appLanguage);
  $: total = calculateTotal(draft.items, draft.tax);
  $: isModern = draft.template === 'modern';

  function setTemplate(template: DocumentDraft['template']): void {
    if (draft.template === template) return;

    draft.template = template;
    if (template === 'classic') {
      draft.currency = 'IDR';
    }

    dispatch('renumber');
  }

  function renumberModern(): void {
    if (draft.template === 'modern') dispatch('renumber');
  }

  function addItem(): void {
    draft.items = [...draft.items, createEmptyItem()];
  }

  function removeItem(index: number): void {
    if (draft.items.length === 1) return;
    draft.items = draft.items.filter((_, itemIndex) => itemIndex !== index);
  }

  function selectClient(): void {
    const client = clients.find((item) => item.id === draft.clientId);
    if (!client) return;

    draft.customerName = client.name;
    draft.customerCompany = client.companyName;
    draft.customerAddress = client.address;
    draft.customerPhone = client.phone;
    draft.customerEmail = client.email;
    dispatch('client');
  }

  function clearClientSelection(): void {
    draft.clientId = '';
  }
</script>

<section class="panel">
  <div class="panel-head">
    <h2>Format</h2>
    <div class="segmented" role="group" aria-label={isEnglish ? 'Document format' : 'Format dokumen'}>
      <button type="button" class:active={!isModern} aria-pressed={!isModern} on:click={() => setTemplate('classic')}>{isEnglish ? 'Classic' : 'Klasik'}</button>
      <button type="button" class:active={isModern} aria-pressed={isModern} on:click={() => setTemplate('modern')}>{isEnglish ? 'Project' : 'Profesional (proyek)'}</button>
    </div>
  </div>

  <div class="panel-body">
    <div class="choice-row">
      <span>{text.documentLanguage}</span>
      <div class="segmented" role="group" aria-label={text.documentLanguage}>
        <button type="button" class:active={draft.language === 'id'} aria-pressed={draft.language === 'id'} on:click={() => (draft.language = 'id')}>Indonesia</button>
        <button type="button" class:active={draft.language === 'en'} aria-pressed={draft.language === 'en'} on:click={() => (draft.language = 'en')}>English</button>
      </div>
    </div>

    {#if !isModern && draft.language === 'en'}
      <p class="form-hint">
        {isEnglish ? 'Overseas client? The Project format adds AUD/USD, SWIFT and a PayPal link.' : 'Klien luar negeri? Format Profesional punya AUD/USD, SWIFT, dan link PayPal.'}
        <button type="button" class="doc-link" on:click={() => setTemplate('modern')}>{isEnglish ? 'Use Project format' : 'Pakai format Profesional'}</button>
      </p>
    {/if}

    {#if isModern}
      <div class="form-grid two">
        <label>
          <span>{isEnglish ? 'Project code' : 'Kode proyek'}</span>
          <input bind:value={draft.projectCode} on:change={renumberModern} placeholder="PPE" />
        </label>
        <label>
          <span>{isEnglish ? 'Currency' : 'Mata uang'}</span>
          <select bind:value={draft.currency}>
            <option value="IDR">IDR (Rupiah)</option>
            <option value="AUD">AUD (Australian Dollar)</option>
            <option value="USD">USD (US Dollar)</option>
          </select>
        </label>
        <label class="full-field">
          <span>{isEnglish ? 'Project name' : 'Nama proyek'}</span>
          <input bind:value={draft.projectName} placeholder="Fusion Field Light (FFL)" />
        </label>
      </div>
    {/if}
  </div>
</section>

<section class="panel">
  <div class="panel-head">
    <h2>{isEnglish ? 'Client' : 'Klien'}</h2>
  </div>
  <div class="panel-body">
    <div class="form-grid two">
      <label>
        <span>{isEnglish ? 'Saved client' : 'Klien tersimpan'}</span>
        <select bind:value={draft.clientId} on:change={selectClient}>
          <option value="">{text.manualInput}</option>
          {#each clients as client (client.id)}
            <option value={client.id}>{client.companyName ? `${client.name} — ${client.companyName}` : client.name}</option>
          {/each}
        </select>
      </label>
      <label>
        <span>{text.clientName}</span>
        <input bind:value={draft.customerName} on:input={clearClientSelection} placeholder="Mr. Anthony" />
      </label>
    </div>

    <details>
      <summary>{isEnglish ? 'Company, address, contact' : 'Perusahaan, alamat, kontak'}</summary>
      <div class="form-grid two">
        <label class="full-field">
          <span>{text.clientCompany}</span>
          <input bind:value={draft.customerCompany} on:input={clearClientSelection} />
        </label>
        <label class="full-field">
          <span>{text.clientAddress}</span>
          <input bind:value={draft.customerAddress} on:input={clearClientSelection} />
        </label>
        <label>
          <span>{text.clientPhone}</span>
          <input bind:value={draft.customerPhone} on:input={clearClientSelection} />
        </label>
        <label>
          <span>{text.clientEmail}</span>
          <input type="email" bind:value={draft.customerEmail} on:input={clearClientSelection} />
        </label>
      </div>
    </details>
  </div>
</section>

<section class="panel">
  <div class="panel-head">
    <h2>{isEnglish ? 'Items' : 'Item pekerjaan'}</h2>
    <AppButton variant="secondary" on:click={addItem}>{isEnglish ? 'Add item' : 'Tambah item'}</AppButton>
  </div>
  <div class="panel-body">
    {#each draft.items as item, index (item.itemKey)}
      <div class="item-row">
        <label>
          <span>{isEnglish ? 'Description' : 'Deskripsi'} {index + 1}</span>
          <input bind:value={item.description} placeholder={isEnglish ? 'Application development' : 'Pengembangan aplikasi'} />
        </label>

        <div class="form-grid three">
          <label>
            <span>{text.quantity}</span>
            <input type="number" min="0" step="any" bind:value={item.quantity} />
          </label>
          <label>
            <span>{text.itemUnit}</span>
            <select bind:value={item.unit}>
              {#each Object.entries(unitLabels) as [unit, label]}
                <option value={unit}>{label}</option>
              {/each}
            </select>
          </label>
          <label>
            <span>{text.unitPrice}</span>
            <input type="number" min="0" step="any" bind:value={item.unitPrice} />
          </label>
        </div>

        <div>
          <span class="field-label">{isEnglish ? 'Detail (optional)' : 'Detail (opsional)'}</span>
          <RichTextEditor bind:value={item.note} language={appLanguage} />
        </div>

        <div class="item-row-foot">
          <AppButton variant="danger" disabled={draft.items.length === 1} on:click={() => removeItem(index)}>{isEnglish ? 'Remove item' : 'Hapus item'}</AppButton>
          <strong>{formatCurrency(item.quantity * item.unitPrice, draft.currency)}</strong>
        </div>
      </div>
    {/each}

    <label>
      <span>{text.tax}</span>
      <input type="number" min="0" step="any" bind:value={draft.tax} />
    </label>

    <div class="total-line">
      <span>{config.totalLabel}</span>
      <strong>{formatCurrency(total, draft.currency)}</strong>
    </div>
  </div>
</section>

<section class="panel">
  <div class="panel-head">
    <h2>{isEnglish ? 'Payment and details' : 'Pembayaran dan detail'}</h2>
  </div>
  <div class="panel-body">
    <div class="form-grid two">
      {#if draft.documentType !== 'offer'}
        <label>
          <span>{isEnglish ? 'Payment method' : 'Metode bayar'}</span>
          <select bind:value={draft.paymentMethod}>
            {#each paymentMethods as method}
              <option value={method}>{getPaymentMethodLabel(method, appLanguage)}</option>
            {/each}
          </select>
        </label>
      {/if}
      {#if draft.documentType === 'invoice'}
        <label>
          <span>{isEnglish ? 'Repeat billing' : 'Tagihan berulang'}</span>
          <select bind:value={draft.repeat}>
            <option value="">{isEnglish ? 'One time' : 'Sekali saja'}</option>
            <option value="weekly">{isEnglish ? 'Every week' : 'Setiap minggu'}</option>
            <option value="monthly">{isEnglish ? 'Every month' : 'Setiap bulan'}</option>
          </select>
        </label>
      {/if}
      <label>
        <span>{config.numberInputLabel}</span>
        <input bind:value={draft.documentNumber} />
      </label>
      <label>
        <span>{draft.documentType === 'receipt' ? (isEnglish ? 'Payment date' : 'Tanggal bayar') : isEnglish ? 'Issue date' : 'Tanggal terbit'}</span>
        <input type="date" bind:value={draft.issueDate} on:change={renumberModern} />
      </label>
      {#if draft.documentType === 'offer' || (draft.documentType === 'invoice' && !isModern)}
        <label>
          <span>{config.secondaryDateLabel}</span>
          <input type="date" bind:value={draft.dueDate} />
        </label>
      {/if}
      <label class="full-field">
        <span>{isModern ? (isEnglish ? 'Closing message' : 'Pesan penutup') : isEnglish ? 'Document note' : 'Catatan dokumen'}</span>
        <textarea rows="3" bind:value={draft.serviceNote} placeholder={isEnglish ? 'Leave blank to use the default' : 'Kosongkan untuk memakai teks bawaan'}></textarea>
      </label>
    </div>
  </div>
</section>
