import type { LegacyContenido } from '../manual/convert';
import { embedManualImages } from './images';
import { renderManualHtml, type ExportOptions } from './render';

export function downloadManualHtml(html: string, titulo = 'Manual'): void {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = (titulo.replace(/[^a-zA-Z0-9áéíóúñÁÉÍÓÚÑ\s_-]/g, '').trim() || 'Manual') + '.html';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PrintWindow = Window & { PagedConfig?: { auto: boolean }; PagedPolyfill?: { preview: () => Promise<unknown> } };

/** Run the bundled polyfill in the print document's realm; it must never paginate the editor. */
export async function printManualPdf(html: string): Promise<void> {
  const { default: pagedScript } = await import('../../node_modules/pagedjs/dist/paged.polyfill.min.js?raw');
  const frame = document.createElement('iframe');
  frame.title = 'Preparando PDF del manual';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => { clearTimeout(timeout); frame.remove(); };
  try {
    await new Promise<void>((resolve, reject) => {
      timeout = setTimeout(() => reject(new Error('No se pudo preparar la vista de impresión.')), 30000);
      frame.onload = () => { clearTimeout(timeout); resolve(); };
      frame.onerror = () => reject(new Error('No se pudo abrir la vista de impresión.'));
      // html is produced only by renderManualHtml with pdf:true (no reader/search script).
      frame.srcdoc = html;
      document.body.append(frame);
    });
    const target = frame.contentWindow as PrintWindow | null;
    const doc = frame.contentDocument;
    if (!target || !doc) throw new Error('Vista de impresión no disponible.');
    target.PagedConfig = { auto: false };
    const script = doc.createElement('script');
    script.textContent = pagedScript;
    doc.head.append(script);
    if (!target.PagedPolyfill) throw new Error('No se pudo cargar Paged.js.');
    if (doc.fonts) await doc.fonts.ready;
    await Promise.all(Array.from(doc.querySelectorAll('img'), img => img.decode().catch(() => undefined)));
    await target.PagedPolyfill.preview();
    // Wait for the paginated layout to reach the rendering pipeline before printing.
    await new Promise<void>(resolve => target.requestAnimationFrame(() => target.requestAnimationFrame(() => resolve())));
    target.addEventListener('afterprint', cleanup, { once: true });
    // Keep the frame alive while the system print dialog is open; also cover browsers without afterprint.
    timeout = setTimeout(cleanup, 10 * 60 * 1000);
    target.focus();
    target.print();
  } catch (error) { cleanup(); throw error; }
}

export async function exportManual(contenido: LegacyContenido, opts: ExportOptions, format: 'html' | 'pdf'): Promise<void> {
  const prepared = await embedManualImages(contenido);
  const html = renderManualHtml(prepared, { ...opts, pdf: format === 'pdf' });
  if (format === 'pdf') await printManualPdf(html);
  else downloadManualHtml(html, opts.titulo);
}
