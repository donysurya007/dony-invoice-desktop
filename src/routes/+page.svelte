<script lang="ts">
  import { onMount } from 'svelte';
  import AppButton from '$lib/components/AppButton.svelte';
  import ClientManager from '$lib/components/ClientManager.svelte';
  import CompanySettings from '$lib/components/CompanySettings.svelte';
  import Dashboard from '$lib/components/Dashboard.svelte';
  import DataTools from '$lib/components/DataTools.svelte';
  import DocumentForm from '$lib/components/DocumentForm.svelte';
  import DocumentHistory from '$lib/components/DocumentHistory.svelte';
  import DocumentPreview from '$lib/components/DocumentPreview.svelte';
  import DocumentRecords from '$lib/components/DocumentRecords.svelte';
  import ModernInvoicePreview from '$lib/components/ModernInvoicePreview.svelte';
  import SendDialog from '$lib/components/SendDialog.svelte';
  import Toast from '$lib/components/Toast.svelte';
  import { createDraft, defaultCompanySettings } from '$lib/constants';
  import { getStatusClass, getStatusLabel } from '$lib/document-config';
  import { getAppDocumentLabel, getAppText } from '$lib/i18n';
  import { deleteClient, deleteDocument, getNextDocumentNumber, getNextProjectNumber, initDatabase, loadClients, loadCompanySettings, loadDocuments, saveCompanySettings, upsertClient, upsertDocument } from '$lib/services/db';
  import { exportDocumentPdf } from '$lib/services/pdf';
  import type { ClientDraft, ClientRecord, CompanySettings as CompanySettingsType, DocumentDraft, DocumentLanguage, DocumentRecord, DocumentStatus, DocumentType, ToastMessage } from '$lib/types';
  import { share, type ShareChannel, type ShareMessage } from '$lib/utils/share';
  import { deriveDocument, findChild, getChain } from '$lib/utils/flow';
  import { addDays, toDateInputValue } from '$lib/utils/format';
  import { getRecurringSeries, type RecurringSeries } from '$lib/utils/recurring';

  type Tab = 'dashboard' | 'document' | 'history' | 'clients' | 'settings';

  const steps: DocumentType[] = ['offer', 'invoice', 'receipt'];

  let activeTab: Tab = 'dashboard';
  let historyFilter: DocumentType | 'all' = 'all';
  let loading = true;
  let saving = false;
  let hasEditor = false;
  let editingDocumentId: string | null = null;
  let company: CompanySettingsType = defaultCompanySettings;
  let appLanguage: DocumentLanguage = defaultCompanySettings.appLanguage;
  let draft: DocumentDraft = createDraft('invoice', '');
  let savedSnapshot = '';
  let documents: DocumentRecord[] = [];
  let clients: ClientRecord[] = [];
  let toast: ToastMessage | null = null;
  let toastTimer: number | undefined;
  let previewWidth = 0;
  let sendTarget: DocumentDraft | null = null;

  $: ui = getAppText(appLanguage);
  $: isEnglish = appLanguage === 'en';
  $: dirty = JSON.stringify(cloneDraft(draft)) !== savedSnapshot;
  $: current = documents.find((document) => document.id === editingDocumentId);
  $: currentSeries = current && getRecurringSeries(documents).find((series) => series.latest.id === current.id);
  $: chain = getChain(documents, draft, editingDocumentId);
  $: label = getAppDocumentLabel(draft.documentType, appLanguage);
  $: nextType = draft.documentType === 'offer' ? ('invoice' as const) : draft.documentType === 'invoice' ? ('receipt' as const) : null;
  $: hasNext = nextType ? Boolean(chain[nextType]) : false;
  $: previewZoom = previewWidth ? Math.min(1, (previewWidth - 16) / 796) : 1;

  function showToast(message: string, type: ToastMessage['type'] = 'info'): void {
    toast = { message, type };
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toast = null), 3200);
  }

  function cloneDraft(document: DocumentDraft): DocumentDraft {
    return {
      documentType: document.documentType,
      language: document.language,
      template: document.template,
      currency: document.currency,
      projectCode: document.projectCode,
      projectName: document.projectName,
      sourceId: document.sourceId,
      sourceNumber: document.sourceNumber,
      repeat: document.repeat,
      seriesId: document.seriesId,
      documentNumber: document.documentNumber,
      issueDate: document.issueDate,
      dueDate: document.dueDate,
      paymentMethod: document.paymentMethod,
      customerName: document.customerName,
      customerCompany: document.customerCompany,
      customerAddress: document.customerAddress,
      customerPhone: document.customerPhone,
      customerEmail: document.customerEmail,
      clientId: document.clientId,
      serviceNote: document.serviceNote,
      tax: document.tax,
      items: document.items.map((item) => ({ ...item }))
    };
  }

  // `unsaved` menandai draf turunan/salinan yang belum ada di database.
  function openEditor(next: DocumentDraft, id: string | null, unsaved = false): void {
    editingDocumentId = id;
    draft = next;
    savedSnapshot = unsaved ? '' : JSON.stringify(cloneDraft(next));
    hasEditor = true;
    activeTab = 'document';
    window.scrollTo(0, 0);
  }

  function mayDiscard(): boolean {
    if (!hasEditor || !dirty) return true;

    return window.confirm(isEnglish ? 'Discard unsaved changes?' : 'Buang perubahan yang belum disimpan?');
  }

  async function refreshData(): Promise<void> {
    documents = await loadDocuments();
    clients = await loadClients();
  }

  async function resolveDocumentNumber(document: DocumentDraft): Promise<string> {
    const code = document.projectCode.trim().toUpperCase();

    if (document.template === 'modern' && code && document.issueDate) {
      return getNextProjectNumber(document.documentType, code, document.issueDate);
    }

    return getNextDocumentNumber(document.documentType);
  }

  // Bahasa, template, mata uang, dan metode bayar mengikuti dokumen terakhir klien tersebut.
  function clientFormat(clientId: string): Partial<DocumentDraft> {
    const last = documents.find((document) => document.clientId === clientId);
    if (!last) return {};

    const { language, template, currency, paymentMethod, projectCode, projectName } = last;

    return { language, template, currency, paymentMethod, projectCode, projectName };
  }

  async function handleClientSelected(): Promise<void> {
    if (editingDocumentId) return;

    draft = { ...draft, ...clientFormat(draft.clientId) };
    await handleRenumber();
  }

  async function createNewDocument(documentType: DocumentType, client?: ClientRecord): Promise<void> {
    if (!mayDiscard()) return;

    const next = createDraft(documentType, '', company.defaultDocumentLanguage);
    if (client) {
      Object.assign(next, { clientId: client.id, customerName: client.name, customerCompany: client.companyName, customerAddress: client.address, customerPhone: client.phone, customerEmail: client.email }, clientFormat(client.id));
    }

    next.documentNumber = await resolveDocumentNumber(next);
    openEditor(next, null);
  }

  async function deriveFrom(source: DocumentRecord, documentType: DocumentType): Promise<void> {
    const isDuplicate = source.documentType === documentType;
    const link = isDuplicate ? { sourceId: '', sourceNumber: '' } : { sourceId: source.id, sourceNumber: source.documentNumber };
    const next = deriveDocument(cloneDraft(source), documentType, '', link);
    next.documentNumber = await resolveDocumentNumber(next);
    openEditor(next, null, true);
  }

  async function handleRenumber(): Promise<void> {
    // Nomor dokumen yang sudah tersimpan tidak diubah otomatis.
    if (editingDocumentId) return;

    const documentNumber = await resolveDocumentNumber(draft);
    draft = { ...draft, documentNumber };
  }

  function validate(): boolean {
    let message = '';
    if (!draft.customerName.trim()) message = isEnglish ? 'Enter the client name first.' : 'Isi nama klien dulu.';
    else if (draft.items.some((item) => !item.description.trim())) message = isEnglish ? 'Every item needs a description.' : 'Setiap item perlu deskripsi.';
    else if (!draft.documentNumber.trim()) message = isEnglish ? 'The document number is empty.' : 'Nomor dokumen masih kosong.';

    if (message) showToast(message, 'error');

    return !message;
  }

  function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  async function setStatus(document: DocumentRecord, status: DocumentStatus): Promise<void> {
    await upsertDocument(document.id, cloneDraft(document), status);
    await refreshData();
  }

  async function save(): Promise<DocumentRecord | null> {
    if (saving || !validate()) return null;

    try {
      saving = true;
      const isNew = !editingDocumentId;
      const status = current?.status ?? (draft.documentType === 'receipt' ? 'paid' : 'draft');
      const saved = await upsertDocument(editingDocumentId, cloneDraft(draft), status);
      editingDocumentId = saved.id;
      draft = cloneDraft(saved);
      savedSnapshot = JSON.stringify(cloneDraft(draft));
      await refreshData();

      // Menyimpan tahap lanjutan ikut memperbarui status dokumen asalnya.
      const source = documents.find((document) => document.id === saved.sourceId);
      if (isNew && source && source.status === 'draft') {
        if (saved.documentType === 'receipt') await setStatus(source, 'paid');
        if (saved.documentType === 'invoice') await setStatus(source, 'approved');
      }

      showToast(isEnglish ? 'Saved.' : 'Tersimpan.', 'success');

      return saved;
    } catch (error) {
      showToast(errorMessage(error), 'error');

      return null;
    } finally {
      saving = false;
    }
  }

  async function openDocument(document: DocumentRecord): Promise<void> {
    if (hasEditor && document.id === editingDocumentId) {
      activeTab = 'document';
      return;
    }
    if (!mayDiscard()) return;

    openEditor(cloneDraft(document), document.id);
  }

  async function goNext(source: DocumentRecord): Promise<void> {
    const target = source.documentType === 'offer' ? 'invoice' : 'receipt';
    const existing = findChild(documents, source.id, target);

    if (existing) return openDocument(existing);
    if (source.id !== editingDocumentId && !mayDiscard()) return;

    await deriveFrom(source, target);
  }

  // Dari editor: simpan dulu bila perlu, baru lanjut ke tahap berikutnya.
  async function continueFlow(): Promise<void> {
    const source = !dirty && current ? current : await save();
    if (source) await goNext(source);
  }

  async function markPaid(document: DocumentRecord): Promise<void> {
    try {
      await setStatus(document, 'paid');
      showToast(isEnglish ? 'Marked as paid.' : 'Ditandai lunas.', 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  async function duplicate(document: DocumentRecord): Promise<void> {
    if (!mayDiscard()) return;

    await deriveFrom(document, document.documentType);
  }

  async function handleDeleteDocument(document: DocumentRecord): Promise<void> {
    if (!window.confirm(`${ui.deleteDocumentConfirm} ${document.documentNumber}?`)) return;

    await deleteDocument(document.id);
    await refreshData();
    await releaseSource(document);

    if (editingDocumentId === document.id) {
      editingDocumentId = null;
      hasEditor = false;
    }

    showToast(ui.deleteDocumentSuccess, 'success');
  }

  // Dokumen asal kembali "menunggu" bila turunannya dihapus atau ternyata salah jenis.
  async function releaseSource(child: DocumentDraft): Promise<void> {
    const source = documents.find((document) => document.id === child.sourceId);
    const advanced = child.documentType === 'receipt' ? 'paid' : 'approved';
    if (source && source.status === advanced && !findChild(documents, source.id, child.documentType)) await setStatus(source, 'draft');
  }

  async function removeOpenDocument(): Promise<void> {
    if (current) {
      await handleDeleteDocument(current);
      if (hasEditor) return;
    } else {
      if (!mayDiscard()) return;
      hasEditor = false;
    }
    activeTab = 'history';
  }

  // Untuk yang salah buat: invoice menjadi penawaran, atau sebaliknya.
  async function changeType(): Promise<void> {
    const target = draft.documentType === 'offer' ? ('invoice' as const) : ('offer' as const);

    if (editingDocumentId && findChild(documents, editingDocumentId, target === 'offer' ? 'receipt' : 'invoice')) {
      const child = getAppDocumentLabel(target === 'offer' ? 'receipt' : 'invoice', appLanguage).toLowerCase();
      showToast(isEnglish ? `Delete the linked ${child} first.` : `Hapus dulu ${child} yang terhubung.`, 'error');
      return;
    }
    if (current && !validate()) return;

    const previous = current;
    const next: DocumentDraft = { ...cloneDraft(draft), documentType: target, sourceId: '', sourceNumber: '', repeat: '', seriesId: '' };

    try {
      next.documentNumber = await resolveDocumentNumber(next);

      if (!previous) {
        draft = next;
        return;
      }

      const name = getAppDocumentLabel(target, appLanguage).toLowerCase();
      const question = isEnglish
        ? `Change ${previous.documentNumber} into a ${name}? It gets the number ${next.documentNumber} and its payment status is reset.`
        : `Ubah ${previous.documentNumber} menjadi ${name}? Nomornya menjadi ${next.documentNumber} dan status bayarnya direset.`;
      if (!window.confirm(question)) return;

      const saved = await upsertDocument(previous.id, next, 'draft');
      draft = cloneDraft(saved);
      savedSnapshot = JSON.stringify(cloneDraft(draft));
      await refreshData();
      await releaseSource(previous);
      showToast(isEnglish ? `Changed into a ${name}.` : `Diubah menjadi ${name}.`, 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    }
  }

  async function createRecurring(series: RecurringSeries): Promise<void> {
    if (!mayDiscard()) return;

    const { latest, seriesId } = series;
    const issueDate = toDateInputValue(new Date());
    const next = deriveDocument(cloneDraft(latest), 'invoice', '', { sourceId: '', sourceNumber: '' });
    const paymentDays = Math.round((Date.parse(latest.dueDate) - Date.parse(latest.issueDate)) / 86400000);
    Object.assign(next, { repeat: latest.repeat, seriesId, issueDate, dueDate: addDays(issueDate, paymentDays) });
    next.documentNumber = await resolveDocumentNumber(next);
    openEditor(next, null, true);
  }

  async function stopRecurring(series: RecurringSeries): Promise<void> {
    const question = isEnglish ? `Stop repeating the invoice for ${series.latest.customerName}?` : `Hentikan tagihan berulang untuk ${series.latest.customerName}?`;
    if (!window.confirm(question)) return;

    await upsertDocument(series.latest.id, { ...cloneDraft(series.latest), repeat: '' }, series.latest.status);
    await refreshData();
    if (editingDocumentId === series.latest.id) draft = { ...draft, repeat: '' };
  }

  async function handleSaveClient(event: CustomEvent<{ id: string | null; draft: ClientDraft }>): Promise<void> {
    try {
      saving = true;
      await upsertClient(event.detail.id, event.detail.draft);
      clients = await loadClients();
      showToast(ui.saveClientSuccess, 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      saving = false;
    }
  }

  async function handleDeleteClient(event: CustomEvent<ClientRecord>): Promise<void> {
    const client = event.detail;
    if (!window.confirm(`${ui.deleteClientConfirm} ${client.name}?`)) return;

    await deleteClient(client.id);
    await refreshData();
    if (draft.clientId === client.id) draft = { ...draft, clientId: '' };
    showToast(ui.deleteClientSuccess, 'success');
  }

  async function handleSaveSettings(event: CustomEvent<CompanySettingsType>): Promise<void> {
    try {
      saving = true;
      await saveCompanySettings(event.detail);
      company = { ...event.detail };
      appLanguage = company.appLanguage;
      showToast(ui.saveSettingsSuccess, 'success');
    } catch {
      showToast(ui.saveSettingsError, 'error');
    } finally {
      saving = false;
    }
  }

  function handleLanguageChange(event: CustomEvent<DocumentLanguage>): void {
    appLanguage = event.detail;
    company = { ...company, appLanguage: event.detail };
  }

  async function send(channel: ShareChannel, message: ShareMessage): Promise<void> {
    try {
      await share(channel, message);
    } catch (error) {
      showToast(`${isEnglish ? 'Could not open the app:' : 'Gagal membuka aplikasi:'} ${errorMessage(error)}`, 'error');
    }
  }

  function openSend(document: DocumentDraft): void {
    sendTarget = cloneDraft(document);
  }

  async function sendDocument(channel: ShareChannel, message: ShareMessage, remember: boolean): Promise<void> {
    const client = clients.find((item) => item.id === sendTarget?.clientId);
    await send(channel, message);

    if (!remember || !client || !((!client.phone && message.phone) || (!client.email && message.email))) return;

    const { name, companyName, address, phone, email } = client;
    await upsertClient(client.id, { name, companyName, address, phone: phone || message.phone || '', email: email || message.email || '' });
    clients = await loadClients();
    showToast(isEnglish ? 'Contact saved to the client.' : 'Kontak disimpan di data klien.', 'success');
  }

  async function exportSendTarget(): Promise<void> {
    if (!sendTarget) return;

    try {
      const path = await exportDocumentPdf(sendTarget, company);
      showToast(`${ui.pdfSaved}: ${path}`, 'success');
    } catch (error) {
      const cancelled = errorMessage(error) === 'Dibatalkan';
      showToast(cancelled ? ui.pdfCancelled : `${ui.pdfFailed} ${errorMessage(error)}`, cancelled ? 'info' : 'error');
    }
  }

  async function exportPdf(): Promise<void> {
    if (!validate()) return;

    try {
      const path = await exportDocumentPdf(draft, company);
      showToast(`${ui.pdfSaved}: ${path}`, 'success');
    } catch (error) {
      const cancelled = errorMessage(error) === 'Dibatalkan';
      showToast(cancelled ? ui.pdfCancelled : `${ui.pdfFailed} ${errorMessage(error)}`, cancelled ? 'info' : 'error');
    }
  }

  function handleShortcut(event: KeyboardEvent): void {
    if (!(event.ctrlKey || event.metaKey) || loading) return;
    const key = event.key.toLowerCase();

    if (key === 's' && activeTab === 'document') {
      event.preventDefault();
      void save();
    } else if (key === 'n') {
      event.preventDefault();
      void createNewDocument('invoice');
    }
  }

  onMount(async () => {
    try {
      await initDatabase();
      company = await loadCompanySettings();
      appLanguage = company.appLanguage;
      await refreshData();
    } catch {
      showToast(ui.databaseLoadError, 'error');
    } finally {
      loading = false;
    }
  });
</script>

<svelte:head>
  <title>Dony Invoice</title>
</svelte:head>

<svelte:window on:keydown={handleShortcut} />

{#if loading}
  <main class="boot-screen">
    <div>
      <strong>Dony Invoice</strong>
      <span>{ui.loading}</span>
    </div>
  </main>
{:else}
  <Toast {toast} />

  {#if sendTarget}
    <SendDialog document={sendTarget} {company} language={appLanguage} on:close={() => (sendTarget = null)} on:pdf={exportSendTarget} on:send={(event) => sendDocument(event.detail.channel, event.detail.message, event.detail.remember)} />
  {/if}

  <main class="app-shell">
    <aside class="sidebar no-print">
      <div class="app-brand">Dony Invoice</div>
      <AppButton full on:click={() => createNewDocument('invoice')}>{isEnglish ? 'New invoice' : 'Invoice baru'}</AppButton>

      <nav>
        <button class:active={activeTab === 'dashboard'} type="button" on:click={() => (activeTab = 'dashboard')}>{isEnglish ? 'Home' : 'Beranda'}</button>
        <button class:active={activeTab === 'history'} type="button" on:click={() => (activeTab = 'history')}>{isEnglish ? 'Documents' : 'Dokumen'}</button>
        <button class:active={activeTab === 'clients'} type="button" on:click={() => (activeTab = 'clients')}>{ui.clients}</button>
        <button class:active={activeTab === 'settings'} type="button" on:click={() => (activeTab = 'settings')}>{ui.settings}</button>
        {#if hasEditor}
          <button class:active={activeTab === 'document'} type="button" on:click={() => (activeTab = 'document')}>{isEnglish ? 'Editing' : 'Sedang dibuka'}: {label}{dirty ? ' •' : ''}</button>
        {/if}
      </nav>

      <kbd>Ctrl+N {isEnglish ? 'new invoice' : 'invoice baru'}<br />Ctrl+S {isEnglish ? 'save' : 'simpan'}</kbd>
    </aside>

    <section class="workspace">
      {#if activeTab === 'dashboard'}
        <Dashboard {documents} language={appLanguage} on:create={(event) => createNewDocument(event.detail)} on:open={(event) => openDocument(event.detail)} on:paid={(event) => markPaid(event.detail)} on:next={(event) => goNext(event.detail)} on:repeat={(event) => createRecurring(event.detail)} on:stop={(event) => stopRecurring(event.detail)} on:send={(event) => openSend(event.detail)} />
      {:else if activeTab === 'history'}
        <DocumentHistory
          {documents}
          bind:filter={historyFilter}
          language={appLanguage}
          on:create={(event) => createNewDocument(event.detail)}
          on:open={(event) => openDocument(event.detail)}
          on:paid={(event) => markPaid(event.detail)}
          on:next={(event) => goNext(event.detail)}
          on:duplicate={(event) => duplicate(event.detail)}
          on:delete={(event) => handleDeleteDocument(event.detail)}
          on:send={(event) => openSend(event.detail)}
        />
      {:else if activeTab === 'document'}
        <div class="editor-bar no-print">
          <div class="page-head">
            <div class="page-head">
              <h1>{label}</h1>
              {#if current}
                <span class="status-pill {getStatusClass(current.status)}">{getStatusLabel(current.status, current.documentType, appLanguage)}</span>
              {/if}
              {#if dirty}
                <span class="cell-sub">{isEnglish ? 'Not saved' : 'Belum disimpan'}</span>
              {/if}
            </div>

            <div class="button-row">
              <AppButton variant="secondary" on:click={exportPdf}>Export PDF</AppButton>
              <AppButton variant="secondary" on:click={() => validate() && openSend(draft)}>{isEnglish ? 'Send' : 'Kirim'}</AppButton>
              {#if draft.documentType === 'invoice' && current?.status === 'draft'}
                <AppButton variant="secondary" on:click={() => current && markPaid(current)}>{isEnglish ? 'Mark paid' : 'Tandai lunas'}</AppButton>
              {/if}
              {#if currentSeries}
                <AppButton variant="secondary" disabled={saving} on:click={() => currentSeries && createRecurring(currentSeries)}>{isEnglish ? 'Create next invoice' : 'Buat tagihan berikutnya'}</AppButton>
              {/if}
              {#if nextType}
                <AppButton variant="secondary" disabled={saving} on:click={continueFlow}>
                  {hasNext ? (isEnglish ? 'Open' : 'Buka') : isEnglish ? 'Create' : 'Buat'} {getAppDocumentLabel(nextType, appLanguage).toLowerCase()}
                </AppButton>
              {/if}
              <AppButton disabled={saving || (!dirty && Boolean(current))} on:click={save}>{saving ? (isEnglish ? 'Saving...' : 'Menyimpan...') : isEnglish ? 'Save' : 'Simpan'}</AppButton>
            </div>
          </div>

          <div class="editor-subbar">
          <ol class="flow" aria-label={isEnglish ? 'Document flow' : 'Alur dokumen'}>
            {#each steps as step}
              <li>
                {#if step === draft.documentType}
                  <span class="flow-step" aria-current="step">
                    <strong>{getAppDocumentLabel(step, appLanguage)}</strong>
                    <span>{draft.documentNumber}</span>
                  </span>
                {:else if chain[step]}
                  <button type="button" on:click={() => chain[step] && openDocument(chain[step])}>
                    <strong>{getAppDocumentLabel(step, appLanguage)}</strong>
                    <span>{chain[step]?.documentNumber}</span>
                  </button>
                {:else}
                  <span class="flow-step">
                    <strong>{getAppDocumentLabel(step, appLanguage)}</strong>
                    <span>{step === 'offer' ? (isEnglish ? 'Skipped (optional)' : 'Dilewati (opsional)') : isEnglish ? 'Not created yet' : 'Belum dibuat'}</span>
                  </span>
                {/if}
              </li>
            {/each}
          </ol>

          <div class="button-row editor-extra">
            <AppButton variant="ghost" on:click={() => window.print()}>Print</AppButton>
            {#if draft.documentType !== 'receipt'}
              <AppButton variant="ghost" disabled={saving} on:click={changeType}>
                {draft.documentType === 'invoice' ? (isEnglish ? 'Change into quotation' : 'Ubah jadi penawaran') : isEnglish ? 'Change into invoice' : 'Ubah jadi invoice'}
              </AppButton>
            {/if}
            <AppButton variant="danger" disabled={saving} on:click={removeOpenDocument}>
              {current ? (isEnglish ? 'Delete document' : 'Hapus dokumen') : isEnglish ? 'Discard draft' : 'Buang draf'}
            </AppButton>
          </div>
          </div>
        </div>

        <div class="content-grid">
          <div class="editor-panel no-print">
            <DocumentForm bind:draft {clients} {appLanguage} on:renumber={handleRenumber} on:client={handleClientSelected} />
            {#if current}
              {#key current.id}
                <DocumentRecords document={current} language={appLanguage} on:paid={() => current && markPaid(current)} on:error={(event) => showToast(event.detail, 'error')} />
              {/key}
            {:else}
              <p class="form-hint">{isEnglish ? 'Save the document to record payments or attach a PDF.' : 'Simpan dokumen untuk mencatat pembayaran atau melampirkan PDF.'}</p>
            {/if}
          </div>
          <div class="preview-panel" bind:clientWidth={previewWidth}>
            <div class="preview-scale" style={`zoom: ${previewZoom}`}>
              {#if draft.template === 'modern'}
                <ModernInvoicePreview {company} document={draft} />
              {:else}
                <DocumentPreview {company} document={draft} />
              {/if}
            </div>
          </div>
        </div>
      {:else if activeTab === 'clients'}
        <div class="page">
          <div class="page-head"><h1>{ui.clients}</h1></div>
          <ClientManager {clients} {saving} language={appLanguage} on:save={handleSaveClient} on:delete={handleDeleteClient} on:invoice={(event) => createNewDocument('invoice', event.detail)} />
        </div>
      {:else}
        <CompanySettings settings={company} {saving} on:save={handleSaveSettings} on:languageChange={handleLanguageChange} />
        <DataTools {company} language={appLanguage} on:changed={refreshData} on:notify={(event) => showToast(event.detail.message, event.detail.type)} />
      {/if}
    </section>
  </main>
{/if}
