import type { LegacyBlock, LegacyContenido } from '../manual/convert';
import { safeUrl } from '../tablas/safety';
import { imageData, text } from './sanitize';

interface ImageSources {
  download: (path: string) => Promise<Blob | null>;
  fetchImage: (url: string) => Promise<Blob | null>;
}

const sources: ImageSources = {
  async download(path) {
    // Same private bucket/download API as legacy export. No storage writes or persisted URLs.
    const { sb } = await import('../lib/supabase');
    const { data, error } = await sb.storage.from('manual-images').download(path);
    return error ? null : data;
  },
  async fetchImage(url) {
    const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
    return response.ok ? response.blob() : null;
  },
};

async function toData(blob: Blob | null): Promise<string | undefined> {
  if (!blob || blob.size > 16 * 1024 * 1024 || !/^image\/(png|jpeg|gif|webp|avif)$/i.test(blob.type)) return;
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(imageData(reader.result));
    reader.onerror = () => resolve(undefined);
    reader.onabort = () => resolve(undefined);
    reader.readAsDataURL(blob);
  });
}

async function boundedImage(work: () => Promise<Blob | null>): Promise<string | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work().then(toData),
      new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 20000); }),
    ]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

/** Resolve URLs (including signed/public src) and storage paths to data URIs on a copy. */
export async function embedManualImages(contenido: LegacyContenido, deps: ImageSources = sources): Promise<LegacyContenido> {
  const cache = new Map<string, Promise<string | undefined>>();
  function cached(key: string, work: () => Promise<Blob | null>) {
    let result = cache.get(key);
    if (!result) { result = boundedImage(work); cache.set(key, result); }
    return result;
  }
  async function embed(b: LegacyBlock): Promise<LegacyBlock> {
    if (!['imagen', 'texto', 'paso'].includes(b.type)) return { ...b };
    const copy = { ...b };
    for (const suffix of ['', '2']) {
      const src = text(b[`src${suffix}`] || (!suffix ? b._externalSrc : ''));
      const path = text(b[`storagePath${suffix}`]);
      let data = imageData(src);
      const url = safeUrl(src);
      if (!data && /^https?:\/\//i.test(url)) data = await cached(`url:${url}`, () => deps.fetchImage(url));
      if (!data && path) data = await cached(`path:${path}`, () => deps.download(path));
      // Keep a non-fetching sentinel for failed optional illustrations, so rendering shows a placeholder.
      copy[`src${suffix}`] = data ?? (src || path ? 'unavailable' : '');
    }
    return copy;
  }
  if (Array.isArray(contenido)) return Promise.all(contenido.map(embed));
  const result = { ...contenido };
  if (contenido.pages?.length) result.pages = await Promise.all(contenido.pages.map(async page => ({ ...page, blocks: await Promise.all((page.blocks ?? []).map(embed)) })));
  else if (contenido.blocks) result.blocks = await Promise.all(contenido.blocks.map(embed));
  return result;
}
