// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest';
import { legacyToV2, v2ToLegacy, type LegacyBlock } from './convert';
import { LEGACY_LABELS, newLegacyBlock, parseLegacyBlock, patchLegacyBlock, type EditableLegacyType } from './legacyBlocks';
import { renderManualHtml } from '../export/render';

const defaults: Record<EditableLegacyType, Record<string, unknown>> = {
  imagen: { storagePath: null, caption: '', width: '100%' },
  tabla: { columnas: ['Columna 1', 'Columna 2'], filas: [['', ''], ['', '']], align: ['left', 'left'] },
  lista: { items: [{ icono: 'check', texto: 'Elemento 1' }, { icono: 'cross', texto: 'Elemento 2' }] },
  separador: {},
  video: { url: '', titulo: '', caption: '', videoType: 'link', src: '' },
  enlace: { url: '', titulo: '', descripcion: '' },
  flujos: { filas: [{ condicion: 'Condición de ejemplo', accion: 'Acción a tomar' }, { condicion: '', accion: '' }], align: ['left', 'left'] },
  codigo: { language: 'javascript', code: '' },
  icono: { iconKey: 'star', size: 48, color: '#2563EB', label: '', align: 'center' },
};
const types = Object.keys(LEGACY_LABELS) as EditableLegacyType[];

describe('legacy source of truth', () => {
  test.each(types)('%s untouched round-trip is byte-identical, including extra keys', type => {
    const original: LegacyBlock[] = [{ id: 'legacy-id', type, order: 4, extra: { unknown: [1, 'a'] }, ...defaults[type], trailing: true }];
    expect(JSON.stringify(v2ToLegacy(legacyToV2(original)))).toBe(JSON.stringify(original));
    const json = JSON.stringify(original[0], null, 2);
    expect(patchLegacyBlock(json, { ...defaults[type], trailing: true })).toBe(json);
  });

  test.each(types)('%s insertion matches the legacy palette shape and renders', type => {
    const block = newLegacyBlock(type, 3);
    expect(block.type).toBe('legado'); expect(block.props.tipo).toBe(type);
    const legacy = parseLegacyBlock(String(block.props.legacy));
    expect(legacy).toEqual({ id: expect.any(String), type, order: 3, ...defaults[type] });
    expect(renderManualHtml(v2ToLegacy({ version: 1, blocks: [block], extras: {}, paged: false }))).toContain(`block-${type}`);
    expect(newLegacyBlock(type, 3).props.legacy).not.toBe(block.props.legacy);
  });

  test('patch preserves key order and only adds the requested fields', () => {
    const json = '{ "z":1, "id":"x", "type":"codigo", "code":"old", "unknown":{"a":2}, "language":"bash" }';
    const patched = patchLegacyBlock(json, { code: '  echo hi\n\n', language: 'bash' });
    expect(Object.keys(JSON.parse(patched))).toEqual(['z', 'id', 'type', 'code', 'unknown', 'language']);
    expect(JSON.parse(patched)).toEqual({ ...JSON.parse(json), code: '  echo hi\n\n' });
    expect(json).toContain('"code":"old"');
  });

  test.each(['', 'null', '[]', '1', '"x"', '{', '{}'])('malformed legacy %s is preserved', json => {
    expect(parseLegacyBlock(json)).toBeNull();
    expect(patchLegacyBlock(json, { code: 'new' })).toBe(json);
  });
});
