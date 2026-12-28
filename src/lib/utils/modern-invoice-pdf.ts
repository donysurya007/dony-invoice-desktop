import { PDFString, StandardFonts, rgb, setCharacterSpacing, type PDFDocument, type PDFFont } from 'pdf-lib';
import type { CompanySettings, DocumentDraft } from '$lib/types';
import { hexToUnitRgb } from './color';
import { layoutModernInvoice, modernPage } from './modern-invoice';

const pageWidth = 595.28;
const pageHeight = 841.89;
const scale = pageWidth / modernPage.width;

function color(value: string): ReturnType<typeof rgb> {
  return rgb(...hexToUnitRgb(value));
}

export async function drawModernInvoice(pdf: PDFDocument, document: DocumentDraft, company: CompanySettings): Promise<void> {
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  // Helvetica bawaan PDF hanya mendukung WinAnsi; karakter lain akan membuat export gagal.
  const clean = (value: string) => Array.from(value.replace(/\s/g, ' '), (char) => (supported.has(char.codePointAt(0)!) ? char : '?')).join('');
  const font = (isBold: boolean): PDFFont => (isBold ? bold : regular);
  const measure = (value: string, size: number, isBold: boolean) => font(isBold).widthOfTextAtSize(clean(value), size);

  for (const primitives of layoutModernInvoice(document, company, measure)) {
    const page = pdf.addPage([pageWidth, pageHeight]);

    for (const item of primitives) {
      if (item.type === 'rect') {
        page.drawRectangle({ x: item.x * scale, y: pageHeight - (item.y + item.height) * scale, width: item.width * scale, height: item.height * scale, color: color(item.color) });
        continue;
      }

      const value = clean(item.text);
      const width = measure(value, item.size, item.bold) + item.spacing * value.length;
      const x = item.align === 'right' ? item.x - width : item.align === 'center' ? item.x - width / 2 : item.x;

      page.pushOperators(setCharacterSpacing(item.spacing * scale));
      page.drawText(value, { x: x * scale, y: pageHeight - item.y * scale, size: item.size * scale, font: font(item.bold), color: color(item.color) });
      page.pushOperators(setCharacterSpacing(0));

      if (item.href) {
        const link = pdf.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [x * scale, pageHeight - (item.y + 4) * scale, (x + width) * scale, pageHeight - (item.y - item.size) * scale],
          Border: [0, 0, 0],
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(item.href) }
        });
        page.node.addAnnot(pdf.context.register(link));
      }
    }
  }
}
