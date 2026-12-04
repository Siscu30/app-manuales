import { validHexColor } from '../manual/richtext';
import { contrast, safeUrl } from '../tablas/safety';

export const text = (value: unknown): string => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
export const escape = (value: unknown): string => text(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Rebuild an inert document from a small allowlist; never serialize database HTML. */
export function sanitizeRich(value: unknown, background = '#ffffff', inline = false): string {
  const doc = new DOMParser().parseFromString(text(value), 'text/html');
  const allowed = new Set(['b', 'i', 'u', 's', 'strong', 'em', 'br', 'p', 'span', 'a']);
  const blocked = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'img', 'video', 'audio']);
  function walk(node: Node): string {
    if (node.nodeType === 3) return escape(node.textContent).replace(/\n/g, '<br>');
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (blocked.has(tag)) return '';
    const children = Array.from(el.childNodes, walk).join('');
    if (!allowed.has(tag)) return children;
    if (tag === 'br') return '<br>';
    let attrs = '';
    if (tag === 'a') {
      const href = safeUrl(el.getAttribute('href'));
      if (!href) return children;
      attrs = ` href="${escape(href)}" rel="noopener noreferrer"`;
    }
    if (tag === 'span') {
      // Accept exactly one color declaration; discard other CSS, even alongside a valid color.
      const match = /^\s*color\s*:\s*(#[\da-f]{3}(?:[\da-f]{3})?)\s*;?\s*$/i.exec(el.getAttribute('style') ?? '');
      const color = validHexColor(match?.[1]);
      if (color && contrast(color, background) >= 4.5) attrs = ` style="color:${color}"`;
    }
    const outTag = tag === 'p' && inline ? 'span' : tag;
    return `<${outTag}${attrs}>${children}</${outTag}>`;
  }
  return Array.from(doc.body.childNodes, walk).join('');
}

export function richText(value: unknown): string {
  return new DOMParser().parseFromString(sanitizeRich(value), 'text/html').body.textContent ?? '';
}

/** Only passive raster images can be embedded. SVG and arbitrary data URLs are rejected. */
export function imageData(value: unknown): string | undefined {
  return typeof value === 'string' && /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z\d+/]+={0,2}$/i.test(value) ? value : undefined;
}

export function videoEmbed(value: unknown): string | undefined {
  const href = safeUrl(value);
  if (!href) return;
  const url = new URL(href);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
  const host = url.hostname.toLowerCase();
  let id: string | undefined;
  if (['youtube.com', 'www.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'].includes(host)) {
    id = url.pathname === '/watch' ? url.searchParams.get('v') ?? undefined : /^\/(?:embed|shorts)\/([\w-]+)$/.exec(url.pathname)?.[1];
  } else if (host === 'youtu.be') id = /^\/([\w-]+)$/.exec(url.pathname)?.[1];
  if (id && /^[\w-]{11}$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
  if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
    const vimeo = /^\/(?:video\/)?(\d+)$/.exec(url.pathname)?.[1];
    if (vimeo) return `https://player.vimeo.com/video/${vimeo}`;
  }
}
