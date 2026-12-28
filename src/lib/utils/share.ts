// Kirim lewat aplikasi email atau WhatsApp milik pengguna. Tautan seperti ini hanya bisa membawa teks,
// jadi PDF dilampirkan sendiri.
import { openUrl } from '@tauri-apps/plugin-opener';
import type { CompanySettings, DocumentDraft } from '$lib/types';
import { calculateTotal, formatCurrency, formatDocumentDate } from './format';

export type ShareChannel = 'email' | 'whatsapp';

export type ShareMessage = { subject: string; body: string; email?: string; phone?: string };

// 0812... menjadi 62812...; nomor berawalan + dipakai apa adanya.
export function whatsappNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');

  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

export function shareUrl(channel: ShareChannel, message: ShareMessage): string {
  if (channel === 'whatsapp') {
    return `https://wa.me/${whatsappNumber(message.phone || '')}?text=${encodeURIComponent(message.body)}`;
  }

  const to = encodeURIComponent(message.email || '').replace(/%40/g, '@');

  return `mailto:${to}?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.body)}`;
}

export async function share(channel: ShareChannel, message: ShareMessage): Promise<void> {
  await openUrl(shareUrl(channel, message));
}

export function documentMessage(document: DocumentDraft, company: CompanySettings): ShareMessage {
  const english = document.language === 'en';
  const total = formatCurrency(calculateTotal(document.items, document.tax), document.currency);
  const date = formatDocumentDate(document.issueDate, document.language);
  const sender = (document.template === 'modern' && company.displayName) || company.name;
  const name = { offer: english ? 'quotation' : 'penawaran', invoice: 'invoice', receipt: english ? 'receipt' : 'kwitansi' }[document.documentType];
  const lines = [
    english ? `Hello ${document.customerName},` : `Halo ${document.customerName},`,
    '',
    english ? `Here is ${name} ${document.documentNumber} dated ${date} for ${total}.` : `Berikut ${name} ${document.documentNumber} tanggal ${date} sebesar ${total}.`
  ];

  if (document.documentType === 'receipt') {
    lines.push(english ? 'Your payment has been received. Thank you.' : 'Pembayaran sudah kami terima. Terima kasih.');
  } else if (document.documentType === 'invoice') {
    lines.push('', english ? 'Payment:' : 'Pembayaran:');
    if (document.paymentMethod === 'PayPal') {
      lines.push(`PayPal: ${company.paypalLink || company.paypalAccount}`);
    } else if (document.paymentMethod === 'Bank Transfer') {
      lines.push(`${company.bankName} ${company.bankAccountNumber} (${company.bankAccountHolder})`);
      if (english && company.bankSwiftCode) lines.push(`SWIFT: ${company.bankSwiftCode}`);
    } else {
      lines.push(document.paymentMethod);
    }
  }

  lines.push('', english ? 'The PDF is attached.' : 'PDF-nya saya lampirkan.', '', english ? 'Thank you,' : 'Terima kasih,', sender);

  return { subject: `${name.charAt(0).toUpperCase()}${name.slice(1)} ${document.documentNumber}`, body: lines.join('\n'), email: document.customerEmail, phone: document.customerPhone };
}
