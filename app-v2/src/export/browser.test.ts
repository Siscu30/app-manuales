// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true,"disableJavaScriptFileLoading":true,"disableCSSFileLoading":true,"disableIframePageLoading":true}}
import { afterEach, describe, expect, test, vi } from 'vitest';
import { downloadManualHtml, exportManual, printManualPdf } from './browser';
import { renderManualHtml } from './render';

vi.mock('../../node_modules/pagedjs/dist/paged.polyfill.min.js?raw', () => ({ default: '/* trusted Paged.js bundle */' }));
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

function printHarness(failure = false) {
  const frame = document.createElement('iframe');
  const doc = document.implementation.createHTMLDocument('PDF');
  const originalCreate = document.createElement.bind(document);
  const order: string[] = [];
  const target = Object.assign(new EventTarget(), {
    PagedConfig: { auto: true },
    PagedPolyfill: undefined as { preview: () => Promise<void> } | undefined,
    focus: vi.fn(),
    print: vi.fn(() => { order.push('print'); }),
    requestAnimationFrame: (cb: FrameRequestCallback) => { cb(0); return 1; },
  });
  const preview = vi.fn(async () => { order.push('paginate'); if (failure) throw new Error('pagination failed'); });
  Object.defineProperty(frame, 'contentWindow', { value: target });
  Object.defineProperty(frame, 'contentDocument', { value: doc });
  const remove = vi.spyOn(frame, 'remove');
  vi.spyOn(document, 'createElement').mockImplementation((tag, options) => tag === 'iframe' ? frame : originalCreate(tag, options));
  vi.spyOn(document.body, 'append').mockImplementation(() => { queueMicrotask(() => frame.dispatchEvent(new Event('load'))); });
  vi.spyOn(doc.head, 'append').mockImplementation((...nodes) => {
    expect(target.PagedConfig.auto).toBe(false);
    expect(nodes[0]).toBeInstanceOf(HTMLScriptElement);
    expect((nodes[0] as HTMLScriptElement).textContent).toBe('/* trusted Paged.js bundle */');
    target.PagedPolyfill = { preview };
  });
  return { frame, target, order, remove, preview };
}

describe('browser export lifecycle', () => {
  test('downloads UTF-8 standalone HTML with a safe filename and revokes the object URL', () => {
    vi.useFakeTimers();
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:manual');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const downloads: { filename: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ filename: this.download, href: this.href });
    });
    const html = renderManualHtml([], { titulo: 'Instalación' });
    downloadManualHtml(html, '../Instalación<script>');
    expect(downloads).toEqual([{ filename: 'Instalaciónscript.html', href: 'blob:manual' }]);
    const blob = create.mock.calls[0][0];
    if (!(blob instanceof Blob)) throw new Error('Expected an HTML blob');
    expect(blob.type).toBe('text/html;charset=utf-8');
    expect(blob.size).toBe(new Blob([html]).size);
    vi.runAllTimers();
    expect(revoke).toHaveBeenCalledWith('blob:manual');
    expect(document.querySelector('a[download]')).toBeNull();
  });

  test('paginates inside the iframe before print and releases it after the dialog closes', async () => {
    vi.useFakeTimers();
    const h = printHarness();
    const html = renderManualHtml([{ type: 'texto', html: 'Contenido actual' }], { pdf: true });
    await printManualPdf(html);
    expect(h.frame.srcdoc).toBe(html);
    expect(h.frame.getAttribute('aria-hidden')).toBe('true');
    expect(h.frame.style.left).toBe('-10000px');
    expect(h.order).toEqual(['paginate', 'print']);
    expect(h.remove).not.toHaveBeenCalled();
    h.target.dispatchEvent(new Event('afterprint'));
    expect(h.remove).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('pagination failure cleans up, propagates the error and does not print', async () => {
    vi.useFakeTimers();
    const h = printHarness(true);
    await expect(exportManual([{ type: 'texto', html: 'Contenido' }], {}, 'pdf')).rejects.toThrow('pagination failed');
    expect(h.target.print).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
