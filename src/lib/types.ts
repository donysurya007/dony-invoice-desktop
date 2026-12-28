export type PaymentMethod = 'Bank Transfer' | 'PayPal' | 'Tunai' | 'QRIS' | 'E-Wallet';

export type DocumentType = 'offer' | 'invoice' | 'receipt';

export type DocumentStatus = 'draft' | 'approved' | 'paid' | 'cancelled';

export type DocumentLanguage = 'id' | 'en';

export type DocumentItemUnit = 'qty' | 'mandays' | 'hrs';

export type RepeatInterval = '' | 'weekly' | 'monthly';

export type DocumentTemplate = 'classic' | 'modern';

export type Currency = 'IDR' | 'AUD' | 'USD';

export type CompanySettings = {
  appLanguage: DocumentLanguage;
  name: string;
  subtitle: string;
  subtitleEn: string;
  businessDescription: string;
  businessDescriptionEn: string;
  address: string;
  phone: string;
  email: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankSwiftCode: string;
  bankCountry: string;
  paypalAccount: string;
  paypalLink: string;
  displayName: string;
  serviceLine: string;
  serviceLineEn: string;
  signerName: string;
  signerRole: string;
  signerRoleEn: string;
  city: string;
  defaultDocumentLanguage: DocumentLanguage;
  defaultNote: string;
  defaultOfferNote: string;
  defaultInvoiceNote: string;
  defaultReceiptNote: string;
  defaultOfferNoteEn: string;
  defaultInvoiceNoteEn: string;
  defaultReceiptNoteEn: string;
  offerColor: string;
  invoiceColor: string;
  receiptColor: string;
  logoDataUrl: string;
  signatureDataUrl: string;
};

export type ClientDraft = {
  name: string;
  companyName: string;
  address: string;
  phone: string;
  email: string;
};

export type ClientRecord = ClientDraft & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type DocumentItem = {
  itemKey: string;
  description: string;
  note: string;
  quantity: number;
  unit: DocumentItemUnit;
  unitPrice: number;
};

export type DocumentDraft = {
  documentType: DocumentType;
  language: DocumentLanguage;
  template: DocumentTemplate;
  currency: Currency;
  projectCode: string;
  projectName: string;
  sourceId: string;
  sourceNumber: string;
  repeat: RepeatInterval;
  seriesId: string;
  documentNumber: string;
  issueDate: string;
  dueDate: string;
  paymentMethod: PaymentMethod;
  clientId: string;
  customerName: string;
  customerCompany: string;
  customerAddress: string;
  customerPhone: string;
  customerEmail: string;
  serviceNote: string;
  tax: number;
  items: DocumentItem[];
};

export type DocumentRecord = DocumentDraft & {
  id: string;
  subtotal: number;
  total: number;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
};

export type PaymentRecord = {
  id: string;
  documentId: string;
  paidDate: string;
  method: string;
  currency: Currency;
  gross: number;
  fee: number;
  net: number;
  transactionId: string;
};

export type AttachmentRecord = {
  id: string;
  documentId: string;
  fileName: string;
};

export type DashboardSummary = {
  documentType: DocumentType;
  label: string;
  count: number;
  total: number;
};

export type ToastMessage = {
  message: string;
  type: 'success' | 'error' | 'info';
};

export type InvoiceDraft = Omit<DocumentDraft, 'documentType' | 'documentNumber' | 'language' | 'clientId' | 'template' | 'currency' | 'projectCode' | 'projectName' | 'sourceId' | 'sourceNumber' | 'repeat' | 'seriesId'> & {
  invoiceNumber: string;
};

export type InvoiceRecord = InvoiceDraft & {
  id: string;
  subtotal: number;
  total: number;
  status: DocumentStatus;
  createdAt: string;
  updatedAt: string;
};
