// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true,"disableJavaScriptFileLoading":true,"disableCSSFileLoading":true,"disableIframePageLoading":true}}
import { describe, expect, test, vi } from 'vitest';
import type { LegacyBlock } from '../manual/convert';
import { embedManualImages } from './images';
import { renderManualHtml } from './render';

const png = 'data:image/png;base64,iVBORw0KGgo=';
const blob = () => new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: 'image/png' });

describe('image embedding (without storage/network access)', () => {
  test('downloads private paths once, supports secondary images and pages, and preserves annotations', async () => {
    const deps = { download: vi.fn(async () => blob()), fetchImage: vi.fn(async () => blob()) };
    const original = { pages: [
      { id: 'a', blocks: [{ type: 'imagen', storagePath: 'same' }, { type: 'paso', storagePath: 'same', storagePath2: 'other' }] },
      { id: 'b', blocks: [{ type: 'texto', storagePath: 'same' }, { type: 'imagen', src: png, storagePath: 'annotated' }] },
    ] };
    const before = JSON.stringify(original);
    const result = await embedManualImages(original, deps);
    expect(deps.download).toHaveBeenCalledTimes(2);
    expect(deps.fetchImage).not.toHaveBeenCalled();
    const doc = new DOMParser().parseFromString(renderManualHtml(result), 'text/html');
    expect(doc.querySelectorAll('img')).toHaveLength(5);
    for (const img of doc.querySelectorAll('img')) expect(img.src).toBe(png);
    expect(JSON.stringify(original)).toBe(before);
  });

  test('embeds signed/public URL src and imported external images; falls back to storage on URL failure', async () => {
    const deps = { download: vi.fn(async () => blob()), fetchImage: vi.fn(async (url: string) => url.includes('fail') ? null : blob()) };
    const result = await embedManualImages([
      { type: 'imagen', src: 'https://example.com/image?token=ephemeral' },
      { type: 'imagen', _externalSrc: 'https://example.com/public.png' },
      { type: 'imagen', src: 'https://example.com/fail', storagePath: 'fallback' },
    ], deps);
    expect(deps.fetchImage).toHaveBeenCalledTimes(3);
    expect(deps.download).toHaveBeenCalledWith('fallback');
    const html = renderManualHtml(result);
    expect(html).not.toContain('token=ephemeral');
    expect(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img')).toHaveLength(3);
  });

  test('failed, unsafe, unsupported or oversized images yield placeholders and never abort the export', async () => {
    const deps = { download: vi.fn(async () => { throw new Error('offline'); }), fetchImage: vi.fn(async () => new Blob(['<svg onload="bad()"/>'], { type: 'image/svg+xml' })) };
    const result = await embedManualImages([
      { type: 'imagen', storagePath: 'missing' },
      { type: 'paso', titulo: 'Paso', src: 'https://example.com/not-raster', src2: 'javascript:bad()' },
      { type: 'texto', html: 'Conservado', src: 'data:image/svg+xml;base64,PHN2Zz4=' },
    ], deps);
    const doc = new DOMParser().parseFromString(renderManualHtml(result), 'text/html');
    expect(doc.querySelectorAll('img')).toHaveLength(0);
    expect(doc.querySelectorAll('.image-placeholder')).toHaveLength(4);
    expect(doc.body.textContent).toContain('Conservado');
    expect(deps.fetchImage).toHaveBeenCalledTimes(1);
    const large = { download: vi.fn(async () => new Blob([new Uint8Array(16 * 1024 * 1024 + 1)], { type: 'image/png' })), fetchImage: deps.fetchImage };
    const oversized = await embedManualImages([{ type: 'imagen', storagePath: 'large' }], large);
    expect(renderManualHtml(oversized)).toContain('Imagen no disponible');
  });

  test('does not download video files or unused active-page blocks when exporting pages', async () => {
    const deps = { download: vi.fn(async () => blob()), fetchImage: vi.fn(async () => blob()) };
    await embedManualImages({ blocks: [{ type: 'imagen', storagePath: 'stale' }], pages: [{ id: 'a', blocks: [{ type: 'video', storagePath: 'video', src: 'https://example.com/video.mp4' }] }] }, deps);
    expect(deps.download).not.toHaveBeenCalled();
    expect(deps.fetchImage).not.toHaveBeenCalled();
  });

  test('object without pages is copied and storage null results are tolerated', async () => {
    const input: { blocks: LegacyBlock[] } = { blocks: [{ type: 'imagen', storagePath: 'not-found' }] };
    const deps = { download: vi.fn(async () => null), fetchImage: vi.fn(async () => null) };
    const result = await embedManualImages(input, deps);
    expect(result).not.toBe(input);
    expect(renderManualHtml(result)).toContain('Imagen no disponible');
  });
});
