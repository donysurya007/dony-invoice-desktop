// Alur dokumen: Penawaran (opsional) → Invoice → Kwitansi, dihubungkan lewat sourceId.
import type { DocumentDraft, DocumentRecord, DocumentType } from '$lib/types';
import { addDays, toDateInputValue } from './format';

export type DocumentChain = Partial<Record<DocumentType, DocumentRecord>>;

export function findChild(documents: DocumentRecord[], id: string, documentType: DocumentType): DocumentRecord | undefined {
  return documents.find((document) => document.sourceId === id && document.documentType === documentType);
}

export function getChain(documents: DocumentRecord[], current: DocumentDraft, currentId: string | null): DocumentChain {
  const chain: DocumentChain = {};
  const byId = (id: string) => documents.find((document) => document.id === id);
  const self = currentId ? byId(currentId) : undefined;
  if (self) chain[self.documentType] = self;

  let parent = byId(current.sourceId);
  while (parent && !chain[parent.documentType]) {
    chain[parent.documentType] = parent;
    parent = byId(parent.sourceId);
  }

  if (chain.offer && !chain.invoice) chain.invoice = findChild(documents, chain.offer.id, 'invoice');
  if (chain.invoice && !chain.receipt) chain.receipt = findChild(documents, chain.invoice.id, 'receipt');

  return chain;
}

// Salinan isi dokumen untuk tahap berikutnya (atau duplikat bila jenisnya sama).
export function deriveDocument(source: DocumentDraft, documentType: DocumentType, documentNumber: string, link: { sourceId: string; sourceNumber: string }): DocumentDraft {
  const issueDate = toDateInputValue(new Date());
  const isDuplicate = documentType === source.documentType;
  let serviceNote = isDuplicate ? source.serviceNote : '';

  if (documentType === 'receipt' && source.template === 'classic' && link.sourceNumber) {
    serviceNote = source.language === 'en' ? `Payment for invoice ${link.sourceNumber}.` : `Pembayaran untuk invoice ${link.sourceNumber}.`;
  }

  return {
    ...source,
    documentType,
    documentNumber,
    issueDate,
    dueDate: documentType === 'receipt' ? issueDate : addDays(issueDate, 7),
    serviceNote,
    sourceId: link.sourceId,
    sourceNumber: link.sourceNumber,
    // Salinan dan kwitansi tidak ikut berulang.
    repeat: '',
    seriesId: '',
    items: source.items.map((item) => ({ ...item }))
  };
}
