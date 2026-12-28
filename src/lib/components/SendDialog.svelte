<script lang="ts">
  import { createEventDispatcher, onMount } from 'svelte';
  import AppButton from './AppButton.svelte';
  import type { CompanySettings, DocumentDraft, DocumentLanguage } from '$lib/types';
  import { documentMessage, type ShareChannel, type ShareMessage } from '$lib/utils/share';

  // Bahasa label jendela mengikuti aplikasi; isi pesan mengikuti bahasa dokumen.
  export let document: DocumentDraft;
  export let company: CompanySettings;
  export let language: DocumentLanguage = 'id';

  const dispatch = createEventDispatcher<{ close: void; pdf: void; send: { channel: ShareChannel; message: ShareMessage; remember: boolean } }>();

  const initial = documentMessage(document, company);
  let phone = initial.phone || '';
  let email = initial.email || '';
  let body = initial.body;
  let remember = false;
  let dialog: HTMLDialogElement;

  $: isEnglish = language === 'en';

  function send(channel: ShareChannel): void {
    dispatch('send', { channel, remember, message: { subject: initial.subject, body, phone: phone.trim(), email: email.trim() } });
  }

  onMount(() => dialog.showModal());
</script>

<dialog bind:this={dialog} class="send-dialog no-print" aria-labelledby="send-title" on:close={() => dispatch('close')}>
  <div class="panel-head">
    <h2 id="send-title">{isEnglish ? 'Send' : 'Kirim'} {document.documentNumber}</h2>
    <AppButton variant="ghost" on:click={() => dialog.close()}>{isEnglish ? 'Close' : 'Tutup'}</AppButton>
  </div>

  <div class="panel-body">
    <div class="form-grid two">
      <label>
        <span>{isEnglish ? 'WhatsApp number' : 'Nomor WhatsApp'}</span>
        <input type="tel" bind:value={phone} placeholder="0812… / +61…" />
      </label>
      <label>
        <span>Email</span>
        <input type="email" bind:value={email} />
      </label>
    </div>
    {#if document.clientId && (!initial.phone || !initial.email)}
      <label class="check-row">
        <input type="checkbox" bind:checked={remember} />
        <span>{isEnglish ? 'Save this contact to the client. It will also appear on their documents.' : 'Simpan kontak ini ke data klien. Kontak juga akan tampil di dokumen klien ini.'}</span>
      </label>
    {/if}
    <label>
      <span>{isEnglish ? 'Message' : 'Pesan'}</span>
      <textarea rows="12" bind:value={body}></textarea>
    </label>
    <div class="attach-note">
      <span>{isEnglish ? 'The PDF is not attached automatically. Export it, then attach it to the message.' : 'PDF tidak terlampir otomatis. Export dulu, lalu lampirkan ke pesan.'}</span>
      <AppButton variant="secondary" on:click={() => dispatch('pdf')}>Export PDF</AppButton>
    </div>
    <div class="button-row dialog-actions">
      <AppButton variant="secondary" on:click={() => send('email')}>{isEnglish ? 'Open email' : 'Buka email'}</AppButton>
      <AppButton on:click={() => send('whatsapp')}>{isEnglish ? 'Open WhatsApp' : 'Buka WhatsApp'}</AppButton>
    </div>
  </div>
</dialog>
