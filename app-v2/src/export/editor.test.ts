// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { EditorManual } from '../manual/EditorManual';
import type { V2Block } from '../manual/convert';

const state = vi.hoisted(() => ({ editor: { document: [] as V2Block[] }, export: vi.fn(), from: vi.fn() }));
vi.mock('../lib/supabase', () => ({ sb: { from: state.from } }));
vi.mock('./index', () => ({ exportManual: state.export }));
vi.mock('@blocknote/core', () => ({ filterSuggestionItems: () => [] }));
vi.mock('@blocknote/core/locales', () => ({ es: {} }));
vi.mock('@blocknote/react', () => ({ useCreateBlockNote: () => state.editor, SuggestionMenuController: () => null, getDefaultReactSlashMenuItems: () => [] }));
vi.mock('@blocknote/mantine', () => ({ BlockNoteView: () => null }));
vi.mock('../manual/schema', () => ({ schema: {}, customSlashItems: () => [] }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  state.from.mockReset(); state.export.mockReset().mockResolvedValue(undefined);
  state.editor.document = [{ type: 'paragraph', props: { legacy: '{"type":"texto","html":"Original"}' }, content: [{ type: 'text', text: 'Edición sin guardar', styles: { bold: true } }] }];
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const mount = async () => { await act(async () => root.render(createElement(EditorManual, { id: 'demo', demo: true, canWrite: false, role: 'visualizador', userId: 'author', mode: 'light', onBack: () => undefined }))); };
function button(label: string) { const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent === label); if (!button) throw new Error(`Missing ${label}`); return button; }

test.each(['HTML', 'PDF'])('Exportar %s uses the current document and works in read-only mode without DB writes', async label => {
  await mount();
  await act(async () => button(`Exportar ${label}`).click());
  expect(state.export).toHaveBeenCalledWith([{ type: 'texto', html: '<b>Edición sin guardar</b>' }], expect.objectContaining({ titulo: 'Central AX PRO: instalación' }), label.toLowerCase());
  expect(state.from).not.toHaveBeenCalled();
  expect(host.textContent).toContain(label === 'PDF' ? 'Selecciona Guardar como PDF' : 'HTML descargado');
});

test('disables both exports while preparing and permits retry after failure', async () => {
  let reject: (error: Error) => void = () => undefined;
  state.export.mockReturnValue(new Promise<void>((_resolve, rejectExport) => { reject = rejectExport; }));
  await mount();
  await act(async () => button('Exportar PDF').click());
  expect(button('Exportar HTML').disabled).toBe(true);
  expect(button('Exportar PDF').disabled).toBe(true);
  await act(async () => reject(new Error('offline')));
  expect(host.textContent).toContain('No se pudo exportar');
  expect(button('Exportar PDF').disabled).toBe(false);
  expect(state.from).not.toHaveBeenCalled();
});
