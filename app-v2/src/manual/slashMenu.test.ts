// @vitest-environment happy-dom
import { BlockNoteEditor } from '@blocknote/core';
import { es } from '@blocknote/core/locales';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { schema, type ManualEditor } from './schema';
import { manualSlashItems } from './slashMenu';
import { v2BlockToLegacy, v2ToLegacy, type V2Block } from './convert';
import { LEGACY_LABELS } from './legacyBlocks';

let editor: ManualEditor;
beforeEach(() => { editor = BlockNoteEditor.create({ schema, dictionary: es }); });
afterEach(() => { editor._tiptapEditor.destroy(); });

test('menu keeps only convertible native items and every custom item, without duplicate media/table entries', () => {
  const items = manualSlashItems(editor);
  expect(items.filter(item => item.key).map(item => item.key).sort()).toEqual(['emoji', 'heading', 'heading_2', 'heading_3', 'paragraph']);
  for (const title of [...Object.values(LEGACY_LABELS), 'Paso', 'Alerta']) expect(items.filter(item => item.title === title)).toHaveLength(1);
});

test.each(['paragraph', 'heading', 'heading_2', 'heading_3'])('native menu item %s always exports to legacy', key => {
  manualSlashItems(editor).find(item => item.key === key)!.onItemClick();
  const block = editor.document[0];
  editor.updateBlock(block, { content: 'Keep this text' });
  const legacy = v2BlockToLegacy(editor.document[0] as unknown as V2Block);
  expect(legacy?.type).toBe(key === 'paragraph' ? 'texto' : key === 'heading_3' ? 'subtitulo' : 'titulo');
  expect(legacy?.html || legacy?.titulo || legacy?.texto).toBe('Keep this text');
});

test('real HTML paste of native list, quote, code and table keeps all text in the legacy output', () => {
  const pasted = editor.tryParseHTMLToBlocks('<ul><li>List text</li><li>Other item</li></ul><blockquote>Quote text</blockquote><pre><code>Code text</code></pre><table><tr><td>Cell one</td><td>Cell two</td></tr></table>');
  editor.replaceBlocks(editor.document, pasted);
  const output = v2ToLegacy({ version: 1, blocks: editor.document as unknown as V2Block[], extras: {}, paged: false });
  const serialized = JSON.stringify(output);
  for (const text of ['List text', 'Other item', 'Quote text', 'Code text', 'Cell one', 'Cell two']) expect(serialized).toContain(text);
});
