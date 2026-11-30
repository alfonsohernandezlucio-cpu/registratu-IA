import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Icon } from './Icon';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/**
 * Visor PDF en ventana modal. Renderiza con pdf.js sobre <canvas> para que funcione
 * igual en escritorio, tabletas y teléfonos (los visores nativos en <iframe> no son confiables en móviles).
 */
export function PdfViewer({
  title,
  load,
  downloadName,
  onClose,
}: {
  title: string;
  load: () => Promise<Blob>;
  downloadName?: string;
  onClose: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pages, setPages] = useState(0);

  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.classList.add('no-scroll');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    let doc: pdfjs.PDFDocumentProxy | null = null;
    (async () => {
      try {
        const b = await load();
        if (cancelled) return;
        setBlob(b);
        doc = await pdfjs.getDocument({ data: new Uint8Array(await b.arrayBuffer()), isEvalSupported: false }).promise;
        if (cancelled || !container.current) return;
        setPages(doc.numPages);
        const host = container.current;
        host.replaceChildren();
        const width = Math.min(host.clientWidth - 16, 900);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i);
          const base = page.getViewport({ scale: 1 });
          const vp = page.getViewport({ scale: (width / base.width) * dpr });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          canvas.style.width = `${vp.width / dpr}px`;
          canvas.setAttribute('aria-label', `Página ${i} de ${doc.numPages}`);
          canvas.setAttribute('role', 'img');
          host.appendChild(canvas);
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
          if (cancelled) return;
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'No fue posible mostrar el documento.');
      }
    })();
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [load]);

  const download = () => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = downloadName ?? 'documento.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-pdf" role="dialog" aria-modal="true" aria-labelledby="pdf-title" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="pdf-title">
            <Icon name="doc" /> {title}
          </h2>
          <div className="modal-actions">
            {downloadName && (
              <button className="btn btn-secondary" onClick={download} disabled={!blob}>
                <Icon name="download" /> <span className="hide-sm">Descargar PDF</span>
              </button>
            )}
            <button ref={closeBtn} className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Cerrar visor">
              <Icon name="close" />
            </button>
          </div>
        </div>
        <div className="modal-body pdf-body">
          {error && (
            <div className="alert alert-error" role="alert">
              <Icon name="warn" /> {error}
            </div>
          )}
          {!error && pages === 0 && (
            <div className="center pad">
              <div className="spinner" /> <p className="muted">Cargando documento…</p>
            </div>
          )}
          <div ref={container} className="pdf-pages" data-testid="pdf-pages" />
        </div>
      </div>
    </div>
  );
}
