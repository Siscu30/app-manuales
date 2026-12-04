import type { LegacyBlock, LegacyContenido } from '../manual/convert';
import { validHexColor } from '../manual/richtext';
import { colorStyle, safeUrl } from '../tablas/safety';
import { escape, imageData, richText, sanitizeRich, text, videoEmbed } from './sanitize';
import { pdfStyles, styles } from './styles';
import { searchScript } from './search';
import { renderIcon } from './icons';

export interface ExportOptions { titulo?: string; empresa?: string; color?: string; fecha?: string; pdf?: boolean }
export interface ExportPage { title: string; blocks: LegacyBlock[] }
const array = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const record = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' ? v as Record<string, unknown> : {};
const blocks = (v: unknown): LegacyBlock[] => array(v).filter((b): b is LegacyBlock => typeof record(b).type === 'string');

export function manualPages(contenido: LegacyContenido): ExportPage[] {
  if (Array.isArray(contenido)) return [{ title: '', blocks: blocks(contenido) }];
  if (Array.isArray(contenido.pages) && contenido.pages.length) return contenido.pages.map((p, i) => ({ title: text(p.title) || text(p.nombre) || `Página ${i + 1}`, blocks: blocks(p.blocks) }));
  return [{ title: '', blocks: blocks(contenido.blocks) }];
}

const align = (v: unknown): string => ['left', 'center', 'right'].includes(text(v)) ? text(v) : 'left';
function image(b: LegacyBlock, second = false, required = false): string {
  const suffix = second ? '2' : '';
  const src = imageData(b[`src${suffix}`]);
  if (!required && !src && !b[`storagePath${suffix}`] && !b[`src${suffix}`]) return '';
  const caption = text(b[`caption${suffix}`]);
  const width = text(b[second ? 'imgWidth2' : 'imgWidth'] ?? b.width);
  const size = /^(?:[1-9]\d?|100)%$/.test(width) ? width : '100%';
  return `<figure>${src ? `<img src="${src}" alt="${escape(caption || 'Ilustración del manual')}" style="width:${size}">` : '<div class="image-placeholder" role="img" aria-label="Imagen no disponible">Imagen no disponible</div>'}${caption ? `<figcaption>${escape(caption)}</figcaption>` : ''}</figure>`;
}

function table(headers: unknown[], rows: unknown[][], alignment: unknown[], title: unknown): string {
  const count = Math.max(headers.length, ...rows.map(r => r.length), 1);
  const head = Array.from({ length: count }, (_, i) => `<th scope="col" style="text-align:${align(alignment[i])}">${escape(headers[i] ?? `Columna ${i + 1}`)}</th>`).join('');
  return `<div class="table-scroll" role="region" tabindex="0" aria-label="${escape(title || 'Tabla del manual')}"><table>${title ? `<caption>${escape(title)}</caption>` : ''}<thead><tr>${head}</tr></thead><tbody>${rows.map(r => `<tr>${Array.from({ length: count }, (_, i) => `<td style="text-align:${align(alignment[i])}">${escape(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

/** Pure and deterministic: no I/O, dates, random IDs, or mutation of the input. */
export function renderManualHtml(contenido: LegacyContenido, opts: ExportOptions = {}): string {
  const title = opts.titulo || 'Manual';
  const brand = validHexColor(opts.color) ?? '#2563eb';
  const brandStyle = colorStyle(brand, '#ffffff');
  const pages = manualPages(contenido);
  const toc: string[] = [];
  const content = pages.map((page, pi) => {
    // Paged.js reserves page-N for its generated sheets; manual anchors need a separate namespace.
    const pageId = `pagina-${pi + 1}`;
    const pageTitle = page.title || title;
    let step = 0;
    let hasSection = false;
    const sections: { id: string; label: string; sub: boolean }[] = [];
    const body = page.blocks.map((b, bi) => {
      const id = `${pageId}-bloque-${bi + 1}`;
      const bg = validHexColor(b.blockBgColor) ?? (b.type === 'titulo' ? brand : b.type === 'codigo' ? '#101b30' : '#ffffff');
      const custom = colorStyle(bg, b.type === 'codigo' ? '#f1f5f9' : b.type === 'titulo' ? '#ffffff' : '#172033');
      const border = validHexColor(b.blockBorderColor);
      const style = `background:${custom.backgroundColor};color:${custom.color};${border ? `--accent:${border};` : ''}`;
      const rich = (v: unknown, inline = false) => sanitizeRich(v, bg, inline);
      let html: string;
      switch (b.type) {
        case 'titulo':
        case 'subtitulo': {
          const heading = b.type === 'titulo' ? b.titulo : b.texto;
          const sub = b.type === 'subtitulo';
          sections.push({ id, label: richText(heading) || 'Sin título', sub });
          const tag = sub && hasSection ? 'h4' : 'h3';
          if (!sub) hasSection = true;
          html = `<${tag}>${rich(heading, true)}</${tag}>${b.subtitulo ? `<p>${rich(b.subtitulo, true)}</p>` : ''}`;
          break;
        }
        case 'texto': html = rich(b.html) + image(b); break;
        case 'alerta': {
          const labels: Record<string, string> = { info: 'Información', advertencia: 'Advertencia', peligro: 'Peligro', exito: 'Éxito' };
          const tipo = Object.prototype.hasOwnProperty.call(labels, text(b.tipo)) ? text(b.tipo) : 'info';
          const backgrounds: Record<string, string> = { info: '#eff6ff', advertencia: '#fefce8', peligro: '#fef2f2', exito: '#f0fdf4' };
          html = `<strong>${labels[tipo]}</strong><div>${sanitizeRich(b.texto, validHexColor(b.blockBgColor) ?? backgrounds[tipo])}</div>`;
          // Color presets carry no database values; custom backgrounds retain validated contrast.
          return `<aside id="${id}" class="block block-alerta alert-${tipo}"${validHexColor(b.blockBgColor) ? ` style="${style}"` : ''}>${html}</aside>`;
        }
        case 'paso':
          if (b.resetStep === true) step = 0;
          step++;
          html = `<p><strong><span class="step-number" aria-label="Paso ${step}">${step}</span>${rich(b.titulo, true)}</strong></p><div>${rich(b.descripcion)}</div><div class="images">${image(b)}${image(b, true)}</div>`;
          break;
        case 'imagen': html = image(b, false, true); break;
        case 'tabla': html = table(array(b.columnas), array(b.filas).map(array), array(b.align), b.titulo); break;
        case 'flujos': html = table(['Condición', 'Acción'], array(b.filas).map(r => [record(r).condicion, record(r).accion]), array(b.align), b.titulo); break;
        case 'lista': html = `<ul>${array(b.items).map(item => {
          const it = record(item);
          return `<li style="text-align:${align(it.align)}"><span class="list-icon" aria-hidden="true">${it.icono === 'cross' ? '✗' : !it.icono || it.icono === 'check' ? '✓' : renderIcon(it.icono, 18)}</span>${escape(typeof item === 'string' ? item : it.texto)}</li>`;
        }).join('')}</ul>`; break;
        case 'separador': return `<hr id="${id}" class="block block-separador">`;
        case 'codigo': html = `<div>${escape(b.language)}</div><pre><code>${escape(b.code)}</code></pre>`; break;
        case 'icono': html = `<div style="text-align:${align(b.align ?? 'center')}"><span role="img" aria-label="${escape(b.label || 'Icono del manual')}">${renderIcon(b.iconKey, b.size, b.color, bg)}</span>${b.label ? `<p>${escape(b.label)}</p>` : ''}</div>`; break;
        case 'enlace': {
          const href = safeUrl(b.url);
          html = `<p>${href ? `<a href="${escape(href)}" rel="noopener noreferrer">${escape(b.titulo || href)}</a>` : escape(b.titulo || 'Enlace no disponible')}</p>${b.descripcion ? `<p>${escape(b.descripcion)}</p>` : ''}`;
          break;
        }
        case 'video': {
          const href = safeUrl(b.url || b.src);
          const embed = opts.pdf || b.videoType === 'file' || b.videoType === 'pdf' ? undefined : videoEmbed(href);
          const label = text(b.titulo || b.caption) || 'Vídeo';
          html = `${embed ? `<iframe src="${embed}" title="${escape(label)}" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-presentation" allowfullscreen></iframe>` : ''}<p${embed ? ' class="print-video"' : ''}>${href ? `<a href="${escape(href)}" rel="noopener noreferrer">${escape(label)} — ${escape(href)}</a>` : 'Vídeo no disponible'}</p>${b.caption ? `<p>${escape(b.caption)}</p>` : ''}`;
          break;
        }
        default: return '';
      }
      return `<div id="${id}" class="block block-${b.type}" style="${style}">${html}</div>`;
    }).join('\n');
    // A real nested list: page > section > subsection. Subsections without a section stay at page level.
    const nested: string[] = [];
    let current: { id: string; label: string; children: typeof sections } | undefined;
    const groups: { id: string; label: string; children: typeof sections }[] = [];
    for (const s of sections) {
      if (s.sub && current) current.children.push(s);
      else {
        const group = { ...s, children: [] };
        groups.push(group);
        if (!s.sub) current = group;
      }
    }
    const link = (s: { id: string; label: string }) => `<a href="#${s.id}">${escape(s.label)}</a>`;
    for (const s of groups) nested.push(`<li>${link(s)}${s.children.length ? `<ol>${s.children.map(child => `<li>${link(child)}</li>`).join('')}</ol>` : ''}</li>`);
    toc.push(`<li>${link({ id: pageId, label: pageTitle })}${nested.length ? `<ol>${nested.join('')}</ol>` : ''}</li>`);
    return `<section class="page" id="${pageId}" aria-labelledby="${pageId}-title"><h2 class="page-title" id="${pageId}-title">${escape(pageTitle)}</h2>${body || '<p>Esta página está vacía.</p>'}</section>`;
  }).join('\n');
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escape(title)}</title><style>${opts.pdf ? pdfStyles : styles}</style></head>
<body${opts.pdf ? ' class="pdf"' : ''} style="--brand:${brand};--on-brand:${brandStyle.color}">
${opts.pdf ? '' : '<a class="skip" href="#content">Saltar al contenido</a>'}
<header class="cover"><div><p>Manual de consulta</p><h1>${escape(title)}</h1>${opts.empresa ? `<p>${escape(opts.empresa)}</p>` : ''}${opts.fecha ? `<p>${escape(opts.fecha)}</p>` : ''}<p>${pages.length} ${pages.length === 1 ? 'página' : 'páginas'}</p><a href="#content">Abrir manual</a></div></header>
${opts.pdf ? '' : '<div class="search"><div class="search-inner"><label for="manual-search">Buscar en el manual</label><input type="search" id="manual-search" autocomplete="off" aria-controls="search-results"><p class="search-status" id="search-status" role="status" aria-live="polite"></p><ol class="search-results" id="search-results" aria-label="Resultados de búsqueda"></ol></div></div>'}
<div class="reader"><nav class="toc" aria-label="Índice"><h2>Índice</h2><ol>${toc.join('')}</ol></nav><main class="content" id="content" tabindex="-1">${content}</main></div>
${opts.pdf ? '' : `<script>${searchScript}</script>`}
</body></html>`;
}
