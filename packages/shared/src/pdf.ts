import { PDFDocument, StandardFonts, rgb, degrees, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';
import { DECLARATION_PARAGRAPHS, DECLARATION_TITLE, DECLARATION_VERSION, DEMO_SIGNATURE_NOTICE } from './catalog';
import type { EmployeeDTO } from './types';
import { SUMIMSA_LOGO_PNG_BASE64, SUMIMSA_LOGO_SIZE } from './brandLogo';

function logoBytes(): Uint8Array {
  const bin = atob(SUMIMSA_LOGO_PNG_BASE64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Generación de la Declaración de Uso Responsable de IA en PDF (lado servidor).
 * El documento SIEMPRE se construye en el servidor a partir de datos validados en la BD;
 * nunca se acepta un PDF proveniente del cliente.
 */

// Colores corporativos tomados del logotipo de SUMIMSA.
const NAVY = rgb(0x01 / 255, 0x19 / 255, 0x71 / 255);
const BLUE = rgb(0x13 / 255, 0x9b / 255, 0xd6 / 255);
const GRAY = rgb(0.38, 0.38, 0.4);
const LIGHT = rgb(0.94, 0.95, 0.97);
const TEXT = rgb(0.12, 0.12, 0.14);

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 50;

/** Las fuentes estándar usan WinAnsi: se reemplazan caracteres no representables (emoji, CJK, etc.). */
const EXTRA_WINANSI = new Set('–—‘’“”•…€™‚„†‡ˆ‰Š‹ŒŽ˜šœžŸ');
export function pdfSafe(input: string): string {
  let out = '';
  for (const ch of input.replace(/[\r\n\t]+/g, ' ')) {
    const cp = ch.codePointAt(0) ?? 0;
    out += (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || EXTRA_WINANSI.has(ch) ? ch : '?';
  }
  return out;
}

export function formatMx(iso: string): string {
  return (
    new Intl.DateTimeFormat('es-MX', {
      timeZone: 'America/Mexico_City',
      dateStyle: 'long',
      timeStyle: 'medium',
    }).format(new Date(iso)) + ' (hora del centro de México)'
  );
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = pdfSafe(text).split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      // Palabra más larga que la línea: se corta por caracteres.
      let w = word;
      while (font.widthOfTextAtSize(w, size) > maxWidth) {
        let i = w.length;
        while (i > 1 && font.widthOfTextAtSize(w.slice(0, i), size) > maxWidth) i--;
        lines.push(w.slice(0, i));
        w = w.slice(i);
      }
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export interface DeclarationPdfInput {
  employee: Pick<EmployeeDTO, 'fullName' | 'email' | 'area' | 'department' | 'position' | 'registeredAt' | 'tools'>;
  folio: string | null;
  acceptedAt: string | null;
  contentSha256: string | null;
  signaturePng: Uint8Array | null;
  authMethod: string;
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private readonly doc: PDFDocument,
    readonly font: PDFFont,
    readonly bold: PDFFont,
    private readonly signed: boolean,
    private readonly logo: PDFImage,
  ) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([A4.w, A4.h]);
    this.pages.push(this.page);
    // Encabezado corporativo
    // Encabezado corporativo: logotipo oficial sobre fondo blanco y doble filete con los colores de la marca.
    const logoH = 40;
    const logoW = (SUMIMSA_LOGO_SIZE.width / SUMIMSA_LOGO_SIZE.height) * logoH;
    this.page.drawImage(this.logo, { x: MARGIN, y: A4.h - 26 - logoH, width: logoW, height: logoH });
    const t1 = 'Registro y Gobierno del';
    const t2 = 'Uso de Inteligencia Artificial';
    for (const [t, dy, f] of [[t1, 40, this.bold], [t2, 53, this.bold]] as const) {
      this.page.drawText(t, { x: A4.w - MARGIN - f.widthOfTextAtSize(t, 9.5), y: A4.h - dy, size: 9.5, font: f, color: NAVY });
    }
    this.page.drawRectangle({ x: 0, y: A4.h - 80, width: A4.w, height: 3, color: BLUE });
    this.page.drawRectangle({ x: 0, y: A4.h - 82, width: A4.w, height: 2, color: NAVY });
    // Marca de agua del prototipo
    this.page.drawText(this.signed ? 'DEMOSTRATIVO' : 'VISTA PREVIA', {
      x: 120,
      y: 260,
      size: 64,
      font: this.bold,
      color: rgb(0.8, 0.84, 0.9),
      opacity: 0.25,
      rotate: degrees(35),
    });
    this.y = A4.h - 110;
  }

  ensure(space: number) {
    if (this.y - space < 70) this.newPage();
  }

  text(t: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; indent?: number; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const indent = opts.indent ?? 0;
    const lines = wrap(t, font, size, A4.w - MARGIN * 2 - indent);
    for (const l of lines) {
      this.ensure(size + 4);
      this.page.drawText(l, { x: MARGIN + indent, y: this.y, size, font, color: opts.color ?? TEXT });
      this.y -= size * 1.42;
    }
    this.y -= opts.gap ?? 0;
  }

  section(title: string) {
    this.ensure(40);
    this.y -= 6;
    this.page.drawRectangle({ x: MARGIN, y: this.y - 5, width: A4.w - MARGIN * 2, height: 20, color: LIGHT });
    this.page.drawRectangle({ x: MARGIN, y: this.y - 5, width: 3, height: 20, color: BLUE });
    this.page.drawText(pdfSafe(title), { x: MARGIN + 10, y: this.y + 1, size: 10.5, font: this.bold, color: NAVY });
    this.y -= 26;
  }

  field(label: string, value: string) {
    const size = 9.5;
    const labelWidth = 140;
    const lines = wrap(value, this.font, size, A4.w - MARGIN * 2 - labelWidth);
    this.ensure(lines.length * size * 1.4 + 4);
    this.page.drawText(pdfSafe(label), { x: MARGIN + 4, y: this.y, size, font: this.bold, color: GRAY });
    for (const l of lines) {
      this.page.drawText(l, { x: MARGIN + labelWidth, y: this.y, size, font: this.font, color: TEXT });
      this.y -= size * 1.4;
    }
    this.y -= 2;
  }
}

export async function buildDeclarationPdf(input: DeclarationPdfInput): Promise<Uint8Array> {
  const signed = Boolean(input.signaturePng && input.acceptedAt && input.folio);
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await doc.embedPng(logoBytes());
  const w = new Writer(doc, font, bold, signed, logo);
  const e = input.employee;

  w.text(DECLARATION_TITLE, { size: 13, bold: true, color: NAVY, gap: 2 });
  w.text(
    `Folio: ${input.folio ?? 'Pendiente (se asigna al firmar)'}    ·    Versión del documento: ${DECLARATION_VERSION}`,
    { size: 8.5, color: GRAY, gap: 8 },
  );

  for (const p of DECLARATION_PARAGRAPHS) w.text(p, { size: 10.5, gap: 6 });

  w.section('Datos del colaborador');
  w.field('Nombre completo', e.fullName);
  w.field('Correo institucional', e.email);
  w.field('Área', e.area);
  w.field('Departamento', e.department);
  w.field('Puesto', e.position);
  w.field('Fecha de registro', formatMx(e.registeredAt));

  w.section(`Herramientas de IA declaradas (${e.tools.length})`);
  e.tools.forEach((t, i) => {
    w.ensure(60);
    w.text(`${i + 1}. ${t.toolName} — ${t.provider}`, { size: 10, bold: true, color: NAVY });
    w.text(`Área de aplicación: ${t.applicationArea}   ·   Frecuencia: ${t.frequency}   ·   Información: ${t.infoType}`, {
      size: 8.8,
      color: GRAY,
      indent: 12,
    });
    w.text(`Uso laboral: ${t.usageDescription}`, { size: 9, indent: 12, gap: 5 });
  });

  // Mantiene juntos la sección de firma, los avisos y la huella (evita páginas casi vacías).
  w.ensure(input.contentSha256 ? 330 : 280);
  w.section('Aceptación y firma');
  const boxTop = w.y;
  w.page.drawRectangle({
    x: MARGIN,
    y: boxTop - 150,
    width: A4.w - MARGIN * 2,
    height: 150,
    borderColor: rgb(0.78, 0.8, 0.85),
    borderWidth: 1,
  });
  if (signed && input.signaturePng) {
    let img: PDFImage;
    try {
      img = await doc.embedPng(input.signaturePng);
    } catch {
      throw new Error('INVALID_SIGNATURE_IMAGE');
    }
    const maxW = 230;
    const maxH = 90;
    const scale = Math.min(maxW / img.width, maxH / img.height, 1);
    w.page.drawImage(img, { x: MARGIN + 15, y: boxTop - 15 - img.height * scale, width: img.width * scale, height: img.height * scale });
  } else {
    w.page.drawText('Pendiente de firma', { x: MARGIN + 60, y: boxTop - 60, size: 14, font: bold, color: rgb(0.7, 0.72, 0.76) });
  }
  w.page.drawLine({ start: { x: MARGIN + 15, y: boxTop - 112 }, end: { x: MARGIN + 255, y: boxTop - 112 }, thickness: 0.8, color: GRAY });
  w.page.drawText(pdfSafe(e.fullName), { x: MARGIN + 15, y: boxTop - 125, size: 9.5, font: bold, color: TEXT });
  w.page.drawText('Firma del colaborador', { x: MARGIN + 15, y: boxTop - 138, size: 8, font, color: GRAY });

  const rx = MARGIN + 280;
  const right: [string, string][] = [
    ['Aceptación:', signed ? 'Casilla de aceptación marcada' : 'Pendiente'],
    ['Fecha y hora:', input.acceptedAt ? formatMx(input.acceptedAt) : 'Pendiente'],
    ['Autenticación:', input.authMethod],
  ];
  let ry = boxTop - 22;
  for (const [k, v] of right) {
    w.page.drawText(k, { x: rx, y: ry, size: 8.5, font: bold, color: GRAY });
    for (const l of wrap(v, font, 8.5, A4.w - MARGIN - rx - 10)) {
      ry -= 11;
      w.page.drawText(l, { x: rx, y: ry, size: 8.5, font, color: TEXT });
    }
    ry -= 15;
  }
  w.y = boxTop - 165;

  w.text(DEMO_SIGNATURE_NOTICE, { size: 8.5, bold: true, color: rgb(0.75, 0.2, 0.15) });
  w.text(
    'Este prototipo captura una firma autógrafa digitalizada con fines demostrativos. Para producción se requiere firma electrónica con identidad verificable (p. ej., e.firma/FIEL o proveedor de firma electrónica avanzada), sellado de tiempo confiable y conservación de evidencias conforme a la normatividad aplicable.',
    { size: 7.8, color: GRAY, gap: 6 },
  );
  if (input.contentSha256) {
    w.text(`Huella SHA-256 del contenido declarado: ${input.contentSha256}`, { size: 7.5, color: GRAY });
    w.text(
      'La integridad de este PDF se verifica contra la huella SHA-256 del archivo registrada en el sistema. Cualquier modificación del archivo invalida la verificación.',
      { size: 7.5, color: GRAY },
    );
  }

  // Pie de página con numeración
  const total = w.pages.length;
  w.pages.forEach((p, i) => {
    p.drawLine({ start: { x: MARGIN, y: 45 }, end: { x: A4.w - MARGIN, y: 45 }, thickness: 0.5, color: rgb(0.85, 0.86, 0.9) });
    p.drawText(pdfSafe(`SUMIMSA · Documento de uso interno · ${input.folio ?? 'Vista previa sin firma'}`), {
      x: MARGIN,
      y: 32,
      size: 7.5,
      font,
      color: GRAY,
    });
    const label = `Página ${i + 1} de ${total}`;
    p.drawText(label, { x: A4.w - MARGIN - font.widthOfTextAtSize(label, 7.5), y: 32, size: 7.5, font, color: GRAY });
  });

  doc.setTitle(input.folio ? `Declaración de uso responsable de IA — ${input.folio}` : 'Declaración de uso responsable de IA — Vista previa');
  doc.setAuthor('SUMIMSA — Sistema de Registro y Gobierno del Uso de IA');
  doc.setSubject(DECLARATION_TITLE);
  doc.setCreator('sumimsa-registro-uso-ia');
  doc.setProducer('sumimsa-registro-uso-ia (pdf-lib)');
  if (input.contentSha256) doc.setKeywords([`folio:${input.folio}`, `content-sha256:${input.contentSha256}`]);
  const at = input.acceptedAt ? new Date(input.acceptedAt) : new Date();
  doc.setCreationDate(at);
  doc.setModificationDate(at);
  return doc.save({ useObjectStreams: true });
}
