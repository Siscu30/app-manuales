// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableJavaScriptEvaluation":true,"disableJavaScriptFileLoading":true,"disableCSSFileLoading":true,"disableIframePageLoading":true}}
import { afterAll, describe, expect, test, vi } from 'vitest';
import WindowErrorUtility from 'happy-dom/lib/window/WindowErrorUtility.js';
import { legacyToV2, v2ToLegacy, type LegacyBlock } from '../manual/convert';
import { renderManualHtml } from './render';
import { sanitizeRich, videoEmbed } from './sanitize';
import { searchScript } from './search';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=';
const fixture: LegacyBlock[] = [
  { type: 'titulo', titulo: '<b>Instalación</b>', subtitulo: 'Guía' },
  { type: 'subtitulo', texto: '<i>Preparación</i>' },
  { type: 'alerta', tipo: 'advertencia', texto: 'Corta la alimentación' },
  { type: 'paso', titulo: 'Marca los taladros', descripcion: 'Usa un nivel', src: png, src2: png, caption: 'Base', caption2: 'Tapa' },
  { type: 'imagen', src: png, caption: 'Equipo' },
  { type: 'tabla', columnas: ['Modelo', 'Consumo'], filas: [['SR-200', '35']], align: ['left', 'right'] },
  { type: 'lista', items: [{ texto: 'Cable', icono: 'check' }, { texto: 'Tornillo', icono: 'cross' }] },
  { type: 'separador' },
  { type: 'texto', html: '<p>Texto <strong>importante</strong></p>' },
  { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', caption: 'Tutorial' },
  { type: 'enlace', titulo: 'Ficha técnica', url: 'https://example.com/ficha?a=1&b=2', descripcion: 'Descarga' },
  { type: 'flujos', filas: [{ condicion: 'Sin red', accion: 'Reiniciar' }] },
  { type: 'codigo', language: 'js', code: 'if (x < 1) console.log("hola")' },
  { type: 'icono', iconKey: 'shield', label: 'Protección', size: 48, color: '#174ca4' },
];
// happy-dom 15 tries to report blocked resources via a null defaultView in DOMParser
// documents. Browsers keep these documents inert. Suppress only that expected diagnostic;
// resource loading and script evaluation remain disabled by the environment settings above.
const blockedResource = vi.spyOn(WindowErrorUtility, 'dispatchError').mockImplementation((_node, error) => {
  if (!/loading is disabled/i.test(error.message)) throw error;
});
afterAll(() => blockedResource.mockRestore());
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('standalone manual export', () => {
  test('renders all 14 block types with semantic content, embedded images and local assets', () => {
    const html = renderManualHtml(fixture, { titulo: 'AX PRO', empresa: 'Empresa', fecha: '19/11/2026' });
    const doc = parse(html);
    for (const b of fixture) expect(doc.querySelector(`.block-${b.type}`), b.type).not.toBeNull();
    expect(doc.documentElement.lang).toBe('es');
    expect(doc.title).toBe('AX PRO');
    expect(doc.querySelector('.cover h1')?.textContent).toBe('AX PRO');
    expect(doc.querySelector('.block-titulo h3 b')?.textContent).toBe('Instalación');
    expect(doc.querySelector('.block-alerta')?.textContent).toContain('Advertencia');
    expect(doc.querySelectorAll('.block-paso img')).toHaveLength(2);
    expect(doc.querySelectorAll('img')).toHaveLength(3);
    for (const img of doc.querySelectorAll('img')) expect(img.src).toBe(png);
    expect(doc.querySelector('th')?.getAttribute('scope')).toBe('col');
    expect(doc.querySelector('.block-tabla td')?.textContent).toBe('SR-200');
    expect(doc.querySelector('.block-flujos')?.textContent).toContain('Sin red');
    expect(doc.querySelector('.block-codigo code')?.textContent).toBe(fixture[12].code);
    expect(doc.querySelector('.block-icono svg path')).not.toBeNull();
    expect(doc.querySelector('iframe')?.src).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
    expect(doc.querySelector('link[rel=stylesheet],script[src]')).toBeNull();
    expect(html).toContain('prefers-reduced-motion');
    expect(html).toContain(':focus-visible');
    expect(html).toContain('width=device-width');
    expect(doc.querySelector('.table-scroll[tabindex="0"]')).not.toBeNull();
  });

  test('builds nested TOC and unique generated anchors across pages regardless of hostile/duplicate DB IDs', () => {
    const contenido = { pages: [
      { id: '" onclick=alert(1)', title: 'Primera <script>bad</script>', blocks: fixture.slice(0, 2) },
      { id: '" onclick=alert(1)', nombre: 'Segunda', blocks: [{ type: 'titulo', id: 'duplicate', titulo: 'Otra sección' }] },
      { id: 'empty', blocks: [] },
    ] };
    const doc = parse(renderManualHtml(contenido));
    expect(doc.querySelectorAll('.page')).toHaveLength(3);
    expect(doc.querySelectorAll('.toc > ol > li')).toHaveLength(3);
    expect(doc.querySelector('.toc > ol > li > ol > li > ol a')?.textContent).toBe('Preparación');
    for (const a of doc.querySelectorAll<HTMLAnchorElement>('.toc a')) expect(doc.getElementById(a.hash.slice(1))).not.toBeNull();
    const ids = Array.from(doc.querySelectorAll('[id]'), el => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(doc.querySelectorAll('script')).toHaveLength(1);
  });

  test.each([false, true])('page and block anchors avoid Paged.js sheet IDs (pdf:%s)', pdf => {
    const html = renderManualHtml({ pages: [
      { id: 'page-1', title: 'Intro', blocks: fixture },
      { id: 'page-2', title: 'Anexo', blocks: [{ type: 'titulo', id: 'page-3', titulo: 'Sección B' }] },
    ] }, { pdf });
    expect(html).not.toContain('id="page-');
    expect(html).not.toContain('href="#page-');
    const doc = parse(html);
    expect(Array.from(doc.querySelectorAll('.page'), page => page.id)).toEqual(['pagina-1', 'pagina-2']);
    for (const block of doc.querySelectorAll('.block')) expect(block.id).toMatch(/^pagina-\d+-bloque-\d+$/);
    // Simulate the sheet IDs Paged.js prepends during preview: TOC targets must still resolve to manual content.
    for (const id of ['page-1', 'page-2']) {
      const sheet = doc.createElement('div'); sheet.id = id; sheet.className = 'pagedjs_page'; doc.body.prepend(sheet);
    }
    for (const link of doc.querySelectorAll<HTMLAnchorElement>('.toc a')) {
      expect(link.hash).toMatch(/^#pagina-\d+(?:-bloque-\d+)?$/);
      expect(doc.getElementById(link.hash.slice(1))?.matches('.page,.block')).toBe(true);
    }
    for (const page of doc.querySelectorAll('.page')) {
      const label = doc.getElementById(page.getAttribute('aria-labelledby') ?? '');
      expect(label?.matches('h2.page-title')).toBe(true);
      expect(label?.id.startsWith(`${page.id}-`)).toBe(true);
    }
  });

  test('exports the current edited v2 document, preserving pages and legacy-only blocks', () => {
    const v2 = legacyToV2({ pages: [{ id: 'p', title: 'Principal', blocks: fixture }] });
    v2.blocks[1].content = [{ type: 'text', text: 'Título editado sin guardar', styles: { bold: true } }];
    const doc = parse(renderManualHtml(v2ToLegacy(v2)));
    expect(doc.querySelector('.block-titulo b')?.textContent).toBe('Título editado sin guardar');
    expect(doc.querySelector('.toc')?.textContent).toContain('Título editado sin guardar');
    expect(doc.querySelector('.block-tabla')).not.toBeNull();
  });

  test('subsections before any section remain siblings with no skipped heading level', () => {
    const doc = parse(renderManualHtml([{ type: 'subtitulo', texto: 'Uno' }, { type: 'subtitulo', texto: 'Dos' }]));
    expect(doc.querySelectorAll('.toc > ol > li > ol > li')).toHaveLength(2);
    expect(doc.querySelector('.toc > ol > li > ol > li > ol')).toBeNull();
    expect(doc.querySelectorAll('.block-subtitulo h3')).toHaveLength(2);
  });

  test('step numbering resets at page boundaries and explicit resetStep', () => {
    const step = { type: 'paso', titulo: 'Paso' };
    const doc = parse(renderManualHtml({ pages: [{ id: 'a', blocks: [step, step, { ...step, resetStep: true }, step] }, { id: 'b', blocks: [step] }] }));
    expect(Array.from(doc.querySelectorAll('.step-number'), n => n.textContent)).toEqual(['1', '2', '1', '2', '1']);
  });

  test('is deterministic and never mutates input (including PDF)', () => {
    const before = JSON.stringify(fixture);
    expect(renderManualHtml(fixture)).toBe(renderManualHtml(fixture));
    expect(renderManualHtml({ blocks: fixture }, { pdf: true })).toBe(renderManualHtml({ blocks: fixture }, { pdf: true }));
    expect(JSON.stringify(fixture)).toBe(before);
    expect(renderManualHtml([])).toContain('Esta página está vacía');
  });

  test('PDF has A4, cover breaks, TOC page counters, footer and protected rows/cards', () => {
    const html = renderManualHtml(fixture, { pdf: true });
    const doc = parse(html);
    expect(doc.body.className).toBe('pdf');
    expect(doc.querySelector('script,.search')).toBeNull();
    expect(html).toContain('size:A4');
    expect(html).toContain('margin:18mm 16mm 20mm');
    expect(html).toContain('target-counter(attr(href), page)');
    expect(html).toContain('counter(page) " / " counter(pages)');
    expect(html).toContain('page:cover');
    expect(html).toContain('.pdf .block-alerta,.pdf .block-paso,.pdf tr,.pdf figure{break-inside:avoid}');
  });

  test('PDF pagination and every TOC target-counter rule are outside media blocks', () => {
    const css = parse(renderManualHtml([], { pdf: true })).querySelector('style')?.textContent ?? '';
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    const rules = Array.from(sheet.cssRules);
    const toc = rules.find(rule => rule instanceof CSSStyleRule && rule.selectorText === '.toc a::after');
    expect(toc?.cssText).toContain('target-counter(attr(href), page)');
    for (const rule of rules) {
      if (rule instanceof CSSMediaRule) {
        expect(rule.cssText).not.toContain('target-counter');
        expect(rule.cssText).not.toContain('break-after: page');
        expect(rule.cssText).not.toContain('break-before: page');
      }
    }
    expect(rules.some(rule => rule instanceof CSSStyleRule && rule.selectorText === '.cover' && rule.style.getPropertyValue('page') === 'cover')).toBe(true);
    expect(rules.some(rule => rule instanceof CSSStyleRule && rule.selectorText === '.page+.page' && rule.style.getPropertyValue('break-before') === 'page')).toBe(true);
  });

  test.each([false, true])('TOC uses one counter rule and CSS dots without unsupported leader() (pdf:%s)', pdf => {
    const css = parse(renderManualHtml([], { pdf })).querySelector('style')?.textContent ?? '';
    expect(css).not.toMatch(/\bleader\s*\(/i);
    expect(css.match(/\.toc a::after\s*\{/g)).toHaveLength(1);
    expect(css).toContain('.toc a::before{content:"";');
    expect(css).toContain('border-bottom:1px dotted currentColor');
    expect(css).toContain('content:target-counter(attr(href), page);');
  });

  test('HTML export retains its print media rules and unchanged default mode', () => {
    const html = renderManualHtml(fixture);
    expect(renderManualHtml(fixture, { pdf: false })).toBe(html);
    const css = parse(html).querySelector('style')?.textContent ?? '';
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    const print = Array.from(sheet.cssRules).find(rule => rule instanceof CSSMediaRule && rule.conditionText === 'print');
    expect(print?.cssText).toContain('target-counter(attr(href), page)');
  });
});

describe('export security boundary', () => {
  test('rich allowlist preserves only allowed formatting and safe links/colors', () => {
    expect(sanitizeRich('<b>B</b><i>I</i><u>U</u><s>S</s><strong>X</strong><em>E</em><br><p>P</p><span style="color:#123">C</span>'))
      .toBe('<b>B</b><i>I</i><u>U</u><s>S</s><strong>X</strong><em>E</em><br><p>P</p><span style="color:#123">C</span>');
    expect(sanitizeRich('<a href="mailto:a@example.com" target="_blank" onclick="bad()">mail</a>')).toBe('<a href="mailto:a@example.com" rel="noopener noreferrer">mail</a>');
    expect(sanitizeRich('<span style="color:#fff">Invisible</span>')).toBe('<span>Invisible</span>');
  });

  test.each([
    '<img src=x onerror=alert(1)><p onclick="alert(1)">safe</p>',
    '<script>alert(1)</script><svg onload="alert(1)"><script>bad()</script></svg>',
    '<a href="javascript:alert(1)">safe</a><a href="data:text/html,bad">safe</a>',
    '<a href="jav&#x61;script:alert(1)">safe</a><a href="java&#9;script:bad()">safe</a>',
    '<span style="color:#123;background:url(javascript:bad())">safe</span>',
    '<span style="color:#123;position:fixed;inset:0">safe</span>',
    '</script><script src="https://evil.test/"></script><iframe srcdoc="bad"></iframe>',
    '<math><mtext><table><mglyph><style><!--</style><img title="--><img src=x onerror=alert(1)>">',
  ])('neutralizes rich HTML payload %s in every rich field', payload => {
    const richBlocks = [
      { type: 'titulo', titulo: payload, subtitulo: payload }, { type: 'subtitulo', texto: payload },
      { type: 'texto', html: payload }, { type: 'alerta', texto: payload }, { type: 'paso', titulo: payload, descripcion: payload },
    ];
    const doc = parse(renderManualHtml(richBlocks, { titulo: payload, empresa: payload, fecha: payload }));
    expect(doc.querySelectorAll('script')).toHaveLength(1);
    expect(doc.querySelector('img,iframe,object,embed,math')).toBeNull();
    for (const el of doc.querySelectorAll('*')) {
      for (const attr of el.attributes) {
        expect(attr.name).not.toMatch(/^on/i);
        if (attr.name === 'href') expect(attr.value).toMatch(/^(#|https?:\/\/|mailto:)/);
        if (attr.name === 'style') expect(attr.value).not.toMatch(/url\(|position|inset|javascript/i);
      }
    }
  });

  test('escapes plain fields and validates every DB enum, color, image and video URL', () => {
    const payload = '"><img src=x onerror=alert(1)></script><script>bad()</script>';
    const doc = parse(renderManualHtml([
      { type: 'tabla', columnas: [payload], filas: [[payload]], align: ['left;position:fixed'] },
      { type: 'flujos', filas: [{ condicion: payload, accion: payload }] },
      { type: 'lista', items: [{ texto: payload, align: payload, icono: payload }] },
      { type: 'codigo', language: payload, code: payload },
      { type: 'icono', iconKey: payload, size: payload, color: '#123;position:fixed', align: payload, label: payload },
      { type: 'alerta', tipo: payload, texto: 'Alerta', blockBgColor: payload },
      { type: 'texto', html: 'Texto', blockBgColor: '#fff;position:fixed', blockBorderColor: payload },
      { type: 'enlace', url: 'javascript:bad()', titulo: payload, descripcion: payload },
      { type: 'imagen', src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', caption: payload, width: payload },
      { type: 'video', url: 'https://youtube.com.evil.test/embed/dQw4w9WgXcQ', titulo: payload },
    ], { titulo: payload, color: payload }));
    expect(doc.querySelectorAll('script')).toHaveLength(1);
    expect(doc.querySelector('iframe,img')).toBeNull();
    expect(doc.querySelector('.alert-info')).not.toBeNull();
    expect(doc.querySelector('.image-placeholder')).not.toBeNull();
    expect(doc.querySelector('.block-enlace a')).toBeNull();
    expect(doc.querySelector('.block-codigo code')?.textContent).toBe(payload);
    expect(doc.querySelector('td')?.getAttribute('style')).toBe('text-align:left');
    expect(doc.body.getAttribute('style')).toContain('--brand:#2563eb;');
  });

  test.each(['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ'])('rebuilds a safe YouTube URL from %s', url => {
    expect(videoEmbed(url)).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });
  test('allows Vimeo IDs and rejects deceptive domains, credentials, ports, protocols and invalid paths', () => {
    expect(videoEmbed('https://vimeo.com/123456')).toBe('https://player.vimeo.com/video/123456');
    expect(videoEmbed('https://player.vimeo.com/video/123456?autoplay=1')).toBe('https://player.vimeo.com/video/123456');
    for (const value of ['http://youtu.be/dQw4w9WgXcQ', 'javascript:bad()', 'https://evil.test/youtube.com', 'https://youtube.com@evil.test/watch?v=dQw4w9WgXcQ', 'https://user@youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com:8443/watch?v=dQw4w9WgXcQ', 'https://youtube.com/embed/invalid', 'https://vimeo.com/evil/path']) expect(videoEmbed(value)).toBeUndefined();
  });

  test('search script is static, has no HTML sinks or inline event handlers, and never interpolates content', () => {
    const doc = parse(renderManualHtml(fixture));
    const hostile = parse(renderManualHtml([{ type: 'texto', html: '</script><script>bad()</script>' }]));
    expect(doc.querySelector('script')?.textContent).toBe(hostile.querySelector('script')?.textContent);
    expect(doc.querySelector('script')?.textContent).toContain('link.textContent =');
    expect(doc.querySelector('script')?.textContent).not.toMatch(/innerHTML|outerHTML|document.write|eval\(/);
    expect(doc.querySelector('[onclick],[oninput],[onerror]')).toBeNull();
  });

  test('search finds literal terms safely across pages and clears results', () => {
    document.body.innerHTML = renderManualHtml({ pages: [
      { id: 'a', title: 'Primera', blocks: [{ type: 'texto', html: '<p>Cable .* especial</p>' }] },
      { id: 'b', title: 'Segunda', blocks: [{ type: 'codigo', code: '<img src=x onerror=bad()>' }] },
    ] });
    // Execute only our static trusted reader program, never database HTML or text.
    new Function(searchScript)();
    const input = document.getElementById('manual-search') as HTMLInputElement;
    input.value = '.*'; input.dispatchEvent(new Event('input'));
    expect(document.querySelectorAll('#search-results a')).toHaveLength(1);
    expect(document.querySelector('#search-results a')?.getAttribute('href')).toBe('#pagina-1-bloque-1');
    input.value = '<img'; input.dispatchEvent(new Event('input'));
    const link = document.querySelector('#search-results a');
    expect(link?.textContent).toContain('<img src=x onerror=bad()>');
    expect(link?.childElementCount).toBe(0);
    expect(link?.getAttribute('href')).toBe('#pagina-2-bloque-1');
    input.value = 'absent'; input.dispatchEvent(new Event('input'));
    expect(document.getElementById('search-status')?.textContent).toBe('Sin resultados');
    input.value = ''; input.dispatchEvent(new Event('input'));
    expect(document.querySelectorAll('#search-results a')).toHaveLength(0);
    expect(document.getElementById('search-status')?.textContent).toBe('');
    document.body.replaceChildren();
  });
});
