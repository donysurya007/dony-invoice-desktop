import type { CompanySettings, DocumentDraft, DocumentItem, DocumentLanguage, DocumentType } from './types';
import { addDays, toDateInputValue } from './utils/format';
import { createKey } from './utils/id';

export const defaultCompanySettings: CompanySettings = {
  appLanguage: 'id',
  name: 'Nama Usaha Anda',
  subtitle: 'Jasa Website & Aplikasi',
  subtitleEn: 'Website & Application Services',
  businessDescription: 'Dokumen Penawaran, Invoice & Kwitansi',
  businessDescriptionEn: 'Quotation, Invoice & Receipt Documents',
  address: '',
  phone: '',
  email: '',
  bankName: '',
  bankAccountNumber: '',
  bankAccountHolder: '',
  bankSwiftCode: '',
  bankCountry: '',
  paypalAccount: '',
  paypalLink: '',
  displayName: '',
  serviceLine: 'Jasa Pengembangan Aplikasi',
  serviceLineEn: 'Application Development Services',
  signerName: '',
  signerRole: '',
  signerRoleEn: '',
  city: '',
  defaultDocumentLanguage: 'id',
  defaultNote: '',
  defaultOfferNote: 'Penawaran ini berlaku sesuai tanggal berlaku yang tercantum dan dapat disesuaikan kembali apabila terdapat perubahan kebutuhan pekerjaan.',
  defaultInvoiceNote: 'Invoice ini berlaku sebagai tagihan resmi atas pekerjaan/layanan yang telah disepakati. Harap lampirkan bukti transfer setelah melakukan pembayaran.',
  defaultReceiptNote: 'Kwitansi ini merupakan bukti pembayaran yang sah atas transaksi yang telah diterima.',
  defaultOfferNoteEn: 'This quotation is valid until the stated validity date and may be adjusted if the scope of work changes.',
  defaultInvoiceNoteEn: 'This invoice is an official billing document for the agreed work or services. Please provide proof of transfer after payment.',
  defaultReceiptNoteEn: 'This receipt is valid proof of payment for the transaction received.',
  offerColor: '#ff6400',
  invoiceColor: '#073645',
  receiptColor: '#067647',
  logoDataUrl: '',
  signatureDataUrl: ''
};

export function createEmptyItem(): DocumentItem {
  return {
    itemKey: createKey(),
    description: '',
    note: '',
    quantity: 1,
    unit: 'qty',
    unitPrice: 0
  };
}

export function createDraft(documentType: DocumentType, documentNumber: string, language: DocumentLanguage = 'id'): DocumentDraft {
  const issueDate = toDateInputValue(new Date());
  const dueDate = addDays(issueDate, 7);

  return {
    documentType,
    language,
    template: 'classic',
    currency: 'IDR',
    projectCode: '',
    projectName: '',
    sourceId: '',
    sourceNumber: '',
    repeat: '',
    seriesId: '',
    documentNumber,
    issueDate,
    dueDate,
    paymentMethod: 'Bank Transfer',
    clientId: '',
    customerName: '',
    customerCompany: '',
    customerAddress: '',
    customerPhone: '',
    customerEmail: '',
    serviceNote: '',
    tax: 0,
    items: [createEmptyItem()]
  };
}
