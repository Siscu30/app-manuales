import type { LegacyBlock } from './convert';

export const LEGACY_LABELS = {
  imagen: 'Imagen', tabla: 'Tabla', lista: 'Lista', separador: 'Separador', video: 'Vídeo',
  enlace: 'Enlace', flujos: 'Flujo de decisiones', codigo: 'Código', icono: 'Icono',
} as const;
export type EditableLegacyType = keyof typeof LEGACY_LABELS;

export function parseLegacyBlock(json: string): LegacyBlock | null {
  try {
    const value: unknown = JSON.parse(json);
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      && 'type' in value && typeof value.type === 'string' ? value as LegacyBlock : null;
  } catch { return null; }
}

/** No normalization on load. Existing keys retain their position, including nested extras. */
export function patchLegacyBlock(json: string, changes: Record<string, unknown>): string {
  const original = parseLegacyBlock(json);
  if (!original) return json;
  const changed = Object.entries(changes).filter(([key, value]) => JSON.stringify(original[key]) !== JSON.stringify(value));
  return changed.length ? JSON.stringify({ ...original, ...Object.fromEntries(changed) }) : json;
}

// Matches BLOCK_TYPES.defaultData / addBlock in app.js. Allocate fresh arrays for every insertion.
export function newLegacyBlock(type: EditableLegacyType, order: number): { type: 'legado'; props: { tipo: EditableLegacyType; legacy: string } } {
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
  const original = { id: crypto.randomUUID(), type, order, ...defaults[type] };
  return { type: 'legado', props: { tipo: type, legacy: JSON.stringify(original) } };
}
