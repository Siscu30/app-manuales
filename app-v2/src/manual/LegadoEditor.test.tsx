// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LegadoEditor } from './LegadoEditor';
import { LegacyMediaContext } from './legacyMedia';
import { newLegacyBlock, patchLegacyBlock, type EditableLegacyType } from './legacyBlocks';
import { legacyToV2, v2ToLegacy, type LegacyBlock } from './convert';
import { renderManualHtml } from '../export/render';
import { iconKeys } from '../export/icons';
import { BlockNoteEditor } from '@blocknote/core';
import { BlockNoteViewRaw } from '@blocknote/react';
import { schema, type ManualEditor } from './schema';

let host: HTMLDivElement, root: Root, json: string, initial: LegacyBlock, editable: boolean;
const change = vi.fn();
const upload = vi.fn(async () => 'user/manual/legacy-id/new.png');
const signedUrl = vi.fn(async () => 'https://storage.example/signed');
let media: NonNullable<React.ContextType<typeof LegacyMediaContext>>;
let liveEditor: ManualEditor | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  editable = true; change.mockClear(); upload.mockClear(); signedUrl.mockClear();
  upload.mockImplementation(async () => 'user/manual/legacy-id/new.png');
  signedUrl.mockImplementation(async () => 'https://storage.example/signed');
  media = { storage: { upload, signedUrl }, userId: 'user', manualId: 'manual', canWrite: true };
});
afterEach(async () => {
  await act(async () => root.unmount());
  liveEditor?._tiptapEditor.destroy(); liveEditor = undefined;
  host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});

function render() {
  root.render(<LegacyMediaContext.Provider value={media}>
    <LegadoEditor legacy={json} blockId="bn-id" editable={editable} onChange={patch => {
      change(patch); json = patchLegacyBlock(json, patch); render();
    }} />
  </LegacyMediaContext.Provider>);
}
async function mount(type: EditableLegacyType, extra: Record<string, unknown> = {}) {
  const calls = change.mock.calls.length;
  initial = { ...JSON.parse(String(newLegacyBlock(type, 5).props.legacy)), id: 'legacy-id', unknown: { nested: ['preserve'] }, blockBgColor: '#abcdef', ...extra };
  json = JSON.stringify(initial); await act(async () => render());
  expect(change).toHaveBeenCalledTimes(calls);
}
function control(label: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const found = [...host.querySelectorAll('label')].find(el => el.textContent?.startsWith(label))?.querySelector('input,select,textarea');
  if (!found) throw new Error(`Missing control ${label}`);
  return found as ReturnType<typeof control>;
}
async function input(label: string, value: string) {
  const el = control(label);
  await act(async () => {
    const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
async function click(label: string) {
  const el = [...host.querySelectorAll('button')].find(el => (el.getAttribute('aria-label') || el.textContent) === label);
  if (!el) throw new Error(`Missing button ${label}`);
  await act(async () => el.click());
}
function expectLegacy(patch: Record<string, unknown>) {
  expect(JSON.parse(json)).toEqual({ ...initial, ...patch });
  const converted = legacyToV2([initial]); converted.blocks[0].props.legacy = json;
  const legacy = v2ToLegacy(converted);
  expect(legacy).toEqual([{ ...initial, ...patch }]);
  expect(renderManualHtml(legacy)).toContain(`block-${initial.type}`);
}

test.each<{
  type: EditableLegacyType; edits: [string, string][]; expected: Record<string, unknown>;
}>([
  { type: 'imagen', edits: [['Pie de imagen', 'Nueva imagen <script>'], ['Ancho (%)', '60%']], expected: { caption: 'Nueva imagen <script>', width: '60%' } },
  { type: 'tabla', edits: [['Columna 1', 'Referencia'], ['Fila 1, columna 2', '<b>Texto plano</b>'], ['Alineación columna 2', 'right']], expected: { columnas: ['Referencia', 'Columna 2'], filas: [['', '<b>Texto plano</b>'], ['', '']], align: ['left', 'right'] } },
  { type: 'lista', edits: [['Elemento 1', 'Nuevo'], ['Icono elemento 1', 'star'], ['Alineación elemento 1', 'right']], expected: { items: [{ icono: 'star', texto: 'Nuevo', align: 'right' }, { icono: 'cross', texto: 'Elemento 2' }] } },
  { type: 'video', edits: [['URL del vídeo', 'https://youtu.be/example'], ['Título', 'Demo'], ['Pie de vídeo', 'Pie']], expected: { url: 'https://youtu.be/example', titulo: 'Demo', caption: 'Pie' } },
  { type: 'enlace', edits: [['URL del enlace', 'mailto:soporte@example.com'], ['Título', 'Soporte'], ['Descripción', 'Dos\nlíneas']], expected: { url: 'mailto:soporte@example.com', titulo: 'Soporte', descripcion: 'Dos\nlíneas' } },
  { type: 'flujos', edits: [['Condición 1', 'Si falla'], ['Acción 2', 'Reintentar'], ['Alineación acción', 'center']], expected: { filas: [{ condicion: 'Si falla', accion: 'Acción a tomar' }, { condicion: '', accion: 'Reintentar' }], align: ['left', 'center'] } },
  { type: 'codigo', edits: [['Lenguaje', 'bash'], ['Código', '  echo "<script>"\n\tls\n\n']], expected: { language: 'bash', code: '  echo "<script>"\n\tls\n\n' } },
  { type: 'icono', edits: [['Icono', 'info'], ['Tamaño (px)', '128'], ['Color hexadecimal', '#abc'], ['Etiqueta', '<img onerror=alert(1)>'], ['Alineación del icono', 'left']], expected: { iconKey: 'info', size: 128, color: '#abc', label: '<img onerror=alert(1)>', align: 'left' } },
])('$type edits only its intended fields and remains exportable', async ({ type, edits, expected }) => {
  await mount(type);
  for (const [label, value] of edits) await input(label, value);
  expectLegacy(expected);
  expect(host.querySelector('script,[onerror]')).toBeNull();
});

test('separador, pagina, unknown and malformed content never update on render', async () => {
  await mount('separador'); expect(host.querySelector('hr')).not.toBeNull(); expect(host.querySelector('input,select,textarea,button')).toBeNull();
  for (const value of ['{"type":"pagina","nombre":"<b>Intro</b>"}', '{"type":"future","extra":1}', 'not json', 'null']) {
    json = value; await act(async () => render());
    expect(json).toBe(value); expect(change).not.toHaveBeenCalled();
    expect(host.querySelector('input,select,textarea,button,b')).toBeNull();
  }
});

test('nested list and flow edits, movement and removal preserve item extras', async () => {
  const one = { texto: 'One', icono: 'cross', metadata: { keep: true } }, two = { texto: 'Two', icono: 'check', align: 'center', extra: 2 };
  await mount('lista', { items: [one, two] });
  await input('Elemento 1', 'Edited');
  await click('Bajar elemento 1');
  expectLegacy({ items: [two, { ...one, texto: 'Edited' }] });
  await click('Subir elemento 2'); await click('Eliminar elemento 2'); await click('Añadir elemento');
  expectLegacy({ items: [{ ...one, texto: 'Edited' }, { icono: 'check', texto: '', align: 'left' }] });
  const row = { condicion: 'Old', accion: 'Keep', extra: { id: 8 } };
  await mount('flujos', { filas: [row] });
  await input('Condición 1', 'New'); await click('Añadir condición');
  expectLegacy({ filas: [{ ...row, condicion: 'New' }, { condicion: '', accion: '' }] });
  await click('Eliminar condición 2'); expectLegacy({ filas: [{ ...row, condicion: 'New' }] });
});

test('table structure keeps alignment and cells attached to columns', async () => {
  await mount('tabla', { columnas: ['A', 'B'], filas: [['a', 'b']], align: ['center', 'right'] });
  await click('Añadir columna');
  expectLegacy({ columnas: ['A', 'B', 'Columna 3'], filas: [['a', 'b', '']], align: ['center', 'right', 'left'] });
  await click('Eliminar columna 1'); await click('Añadir fila');
  expectLegacy({ columnas: ['B', 'Columna 3'], filas: [['b', ''], ['', '']], align: ['right', 'left'] });
  await click('Eliminar fila 1'); await click('Eliminar columna 2'); await click('Eliminar columna 1');
  expectLegacy({ columnas: [], filas: [[]], align: [] });
  await click('Añadir columna'); expectLegacy({ columnas: ['Columna 1'], filas: [['']], align: ['left'] });
});

test('pickers expose the known icon library plus cross for lists', async () => {
  await mount('icono');
  expect([...control('Icono').querySelectorAll('option')].map(o => o.value)).toEqual(iconKeys);
  await mount('lista');
  const options = [...control('Icono elemento 1').querySelectorAll('option')].map(o => o.value);
  expect(options).toContain('cross'); for (const key of iconKeys) expect(options).toContain(key);
});

test.each(['video', 'enlace'] as const)('%s invalid URL stays a draft and never becomes a link or stored edit', async type => {
  await mount(type);
  const label = type === 'video' ? 'URL del vídeo' : 'URL del enlace';
  for (const url of ['javascript:alert(1)', 'data:text/html,bad', 'ftp://example.com', 'https://x.test/\u0001']) {
    await input(label, url); expect(control(label).getAttribute('aria-invalid')).toBe('true');
    expect(host.querySelector('a')).toBeNull(); expect(change).not.toHaveBeenCalled();
  }
  if (type === 'video') { await input(label, 'mailto:a@b.test'); expect(change).not.toHaveBeenCalled(); }
  await input(label, 'https://example.com/watch'); expect(control(label).getAttribute('aria-invalid')).toBe('false');
  expect(host.querySelector('a')?.getAttribute('href')).toBe('https://example.com/watch');
  await input(label, ''); expectLegacy({ url: '' });
});

test('icon size, hex and image width validate without rewriting existing invalid fields', async () => {
  await mount('icono', { color: 'red', size: 500 }); const saved = json;
  for (const value of ['0', '11', '129', '24.5']) await input('Tamaño (px)', value);
  for (const value of ['red', '#xx0000', 'url(javascript:bad)']) await input('Color hexadecimal', value);
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled();
  await input('Tamaño (px)', '12'); await input('Color hexadecimal', '#AABBCC'); expectLegacy({ size: 12, color: '#AABBCC' });
  await mount('imagen');
  for (const width of ['0%', '101%', '50px', 'expression(bad)']) await input('Ancho (%)', width);
  expect(change).toHaveBeenCalledTimes(2);
});

test.each(['imagen', 'tabla', 'lista', 'separador', 'video', 'enlace', 'flujos', 'codigo', 'icono'] as const)('%s read-only controls cannot edit or upload', async type => {
  editable = false; await mount(type); const saved = json;
  expect(host.querySelector('fieldset')?.disabled).toBe(true);
  for (const el of host.querySelectorAll('input,textarea,select,button')) expect(el.closest('fieldset')?.disabled).toBe(true);
  if (type === 'codigo') await input('Código', 'forged');
  if (type === 'lista') await click('Añadir elemento');
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled(); expect(upload).not.toHaveBeenCalled();
});

test('keyboard and paste events in controls do not reach BlockNote ancestors', async () => {
  await mount('codigo'); const handler = vi.fn();
  for (const type of ['keydown', 'keyup', 'keypress', 'paste', 'copy', 'cut']) {
    document.addEventListener(type, handler);
    control('Código').dispatchEvent(type.startsWith('key') ? new KeyboardEvent(type, { bubbles: true, key: 'a', keyCode: 97 }) : new Event(type, { bubbles: true }));
    document.removeEventListener(type, handler);
  }
  expect(handler).not.toHaveBeenCalled();
  await input('Código', ''); expect(change).not.toHaveBeenCalled();
});

async function selectFile() {
  const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['image'], 'photo.png', { type: 'image/png' })] });
  await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
}

test('signed images replace src, preserve edits made while uploading, and show failures as placeholders', async () => {
  let finish!: (path: string) => void;
  upload.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  await mount('imagen', { storagePath: 'old/path.png', src: 'https://public.example/old.png', _externalSrc: 'https://public.example/imported.png' });
  expect(signedUrl).toHaveBeenCalledWith('old/path.png');
  expect(host.querySelector('img')?.src).toBe('https://storage.example/signed');
  expect(host.querySelector('img')?.src).not.toContain('public.example');
  await selectFile();
  expect(upload).toHaveBeenCalledWith(expect.any(File), { userId: 'user', manualId: 'manual', blockId: 'legacy-id' }, true);
  await input('Pie de imagen', 'Caption during upload');
  await act(async () => finish('user/manual/legacy-id/new.png'));
  expectLegacy({ storagePath: 'user/manual/legacy-id/new.png', src: '', _externalSrc: '', caption: 'Caption during upload' });
  await act(async () => host.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(host.querySelector('img')).toBeNull(); expect(host.textContent).toContain('Imagen no disponible');
});

test('upload and signing failures preserve JSON and give accessible feedback', async () => {
  signedUrl.mockResolvedValue(''); upload.mockRejectedValue(new Error('Upload failed'));
  await mount('imagen', { storagePath: 'missing.png' }); const saved = json;
  expect(host.querySelector('img')).toBeNull();
  await selectFile();
  expect(host.querySelector('[role=status]')?.textContent).toBe('Upload failed');
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled();
});

test('uploaded video uses a signed preview without changing storagePath or videoType', async () => {
  await mount('video', { videoType: 'file', storagePath: 'user/manual/videos/clip/123.mp4', url: '', src: '' });
  const saved = json;
  expect(signedUrl).toHaveBeenCalledWith('user/manual/videos/clip/123.mp4');
  const video = host.querySelector('video')!;
  expect(video.controls).toBe(true); expect(video.getAttribute('aria-label')).toBe('Vídeo subido');
  expect(video.src).toBe('https://storage.example/signed');
  expect(host.querySelector('figcaption')?.textContent).toBe('Vídeo subido');
  expect([...host.querySelectorAll('label')].some(label => label.textContent?.startsWith('URL del vídeo'))).toBe(false);
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled();
  await input('Título', 'Vídeo de montaje'); await input('Pie de vídeo', 'Paso a paso');
  expectLegacy({ titulo: 'Vídeo de montaje', caption: 'Paso a paso' });
  await act(async () => video.dispatchEvent(new Event('error')));
  expect(host.querySelector('video')).toBeNull(); expect(host.querySelector('[role=status]')?.textContent).toBe('Vídeo no disponible');
});

test.each(['link', 'youtube'])('URL field remains editable for videoType %s', async videoType => {
  await mount('video', { videoType });
  await input('URL del vídeo', 'https://youtu.be/example');
  expectLegacy({ url: 'https://youtu.be/example' });
  expect(host.querySelector('video')).toBeNull(); expect(signedUrl).not.toHaveBeenCalled();
});

test('video signing failure shows a placeholder in read-only mode with no writes', async () => {
  signedUrl.mockRejectedValue(new Error('offline')); editable = false;
  await mount('video', { videoType: 'file', storagePath: 'videos/private.mp4' }); const saved = json;
  expect(host.querySelector('video')).toBeNull(); expect(host.querySelector('[role=status]')?.textContent).toBe('Vídeo no disponible');
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled(); expect(upload).not.toHaveBeenCalled();
});

test('video ignores a stale signing response after its source changes', async () => {
  let finish!: (url: string) => void;
  signedUrl.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await mount('video', { videoType: 'file', storagePath: 'videos/old.mp4' });
  json = patchLegacyBlock(json, { storagePath: 'videos/new.mp4' }); await act(async () => render());
  expect(host.querySelector('video')?.src).toBe('https://storage.example/signed');
  await act(async () => finish('https://storage.example/stale'));
  expect(host.querySelector('video')?.src).toBe('https://storage.example/signed');
  expect(change).not.toHaveBeenCalled();
});

test('canWrite gates image upload even if the editor is editable', async () => {
  media.canWrite = false; await mount('imagen'); await selectFile();
  expect(host.querySelector<HTMLInputElement>('input[type=file]')?.disabled).toBe(true);
  expect(upload).not.toHaveBeenCalled(); expect(change).not.toHaveBeenCalled();
});

test('an upload completing after permissions are revoked does not alter the block', async () => {
  let finish!: (path: string) => void;
  upload.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  await mount('imagen'); const saved = json; await selectFile();
  editable = false; media = { ...media, canWrite: false }; await act(async () => render());
  await act(async () => finish('new/path.png'));
  expect(json).toBe(saved); expect(change).not.toHaveBeenCalled();
});

test('real BlockNote view edits legacy JSON, ignores input shortcuts, and disables controls on permission change', async () => {
  const original: LegacyBlock = { id: 'legacy-code', type: 'codigo', language: 'bash', code: 'old', extra: { preserve: true } };
  liveEditor = BlockNoteEditor.create({ schema, initialContent: legacyToV2([original]).blocks as never });
  const editor = liveEditor;
  await act(async () => root.render(<BlockNoteViewRaw editor={editor} editable />));
  const update = vi.spyOn(editor, 'updateBlock');
  expect(control('Código').value).toBe('old');
  const before = editor.document;
  await act(async () => control('Código').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'b', ctrlKey: true })));
  expect(editor.document).toEqual(before); expect(update).not.toHaveBeenCalled();
  await input('Código', '  edited\n\n');
  expect(update).toHaveBeenCalledTimes(1);
  const actual = editor.document.find(block => block.type === 'legado')!;
  expect(JSON.parse(actual.props.legacy)).toEqual({ ...original, code: '  edited\n\n' });
  await act(async () => root.render(<BlockNoteViewRaw editor={editor} editable={false} />));
  expect(editor.isEditable).toBe(false);
  expect(host.querySelector('fieldset')?.disabled).toBe(true);
  await input('Código', 'forged'); expect(update).toHaveBeenCalledTimes(1);
});

test('real BlockNote upload merges into the latest legacy block and retains its original ID', async () => {
  let finish!: (path: string) => void;
  upload.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const original: LegacyBlock = { id: 'legacy-image', type: 'imagen', storagePath: null, caption: 'old', width: '100%', extra: 7 };
  liveEditor = BlockNoteEditor.create({ schema, initialContent: legacyToV2([original]).blocks as never });
  const editor = liveEditor;
  await act(async () => root.render(<LegacyMediaContext.Provider value={media}><BlockNoteViewRaw editor={editor} editable /></LegacyMediaContext.Provider>));
  await selectFile();
  await input('Pie de imagen', 'Edited while uploading');
  await act(async () => finish('user/manual/legacy-image/new.png'));
  expect(upload).toHaveBeenCalledWith(expect.any(File), { userId: 'user', manualId: 'manual', blockId: 'legacy-image' }, true);
  const actual = editor.document.find(block => block.type === 'legado')!;
  expect(JSON.parse(actual.props.legacy)).toEqual({ ...original, storagePath: 'user/manual/legacy-image/new.png', caption: 'Edited while uploading' });
});
