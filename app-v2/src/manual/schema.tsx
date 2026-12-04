import { BlockNoteSchema, defaultBlockSpecs, defaultStyleSpecs, insertOrUpdateBlockForSlashMenu } from '@blocknote/core';
import { createReactBlockSpec, createReactStyleSpec } from '@blocknote/react';
import type { DefaultReactSuggestionItem } from '@blocknote/react';
import { validHexColor } from './richtext';
import { LegadoEditor } from './LegadoEditor';
import { LEGACY_LABELS, newLegacyBlock, patchLegacyBlock, type EditableLegacyType } from './legacyBlocks';

// Bloques propios del editor nuevo. Todo el texto se pinta como texto (React escapa): ningún
// valor de la base de datos se inserta como HTML.

const ALERTA_LABEL: Record<string, string> = { info: 'Información', advertencia: 'Advertencia', peligro: 'Peligro', exito: 'Correcto' };

export const Paso = createReactBlockSpec(
  { type: 'paso', propSchema: { descripcion: { default: '' }, legacy: { default: '' } }, content: 'inline' },
  {
    render: ({ block, editor, contentRef }) => (
      <div className="bk-paso">
        {/* La numeración la pone un contador CSS: se recalcula sola al arrastrar o borrar pasos. */}
        <span className="bk-paso-n" aria-hidden="true" />
        <div className="bk-paso-body">
          <div className="bk-paso-title" ref={contentRef} />
          <textarea
            className="bk-paso-desc" rows={1} placeholder="Describe el paso…" aria-label="Descripción del paso"
            value={block.props.descripcion} readOnly={!editor.isEditable}
            onChange={(e) => editor.updateBlock(block, { props: { descripcion: e.target.value } })}
          />
        </div>
      </div>
    ),
  },
);

export const Alerta = createReactBlockSpec(
  {
    type: 'alerta',
    propSchema: { tipo: { default: 'info', values: ['info', 'advertencia', 'peligro', 'exito'] as const }, legacy: { default: '' } },
    content: 'inline',
  },
  {
    render: ({ block, editor, contentRef }) => (
      <div className={`bk-alerta t-${block.props.tipo}`}>
        <select
          className="bk-alerta-tipo" aria-label="Tipo de alerta" value={block.props.tipo} disabled={!editor.isEditable}
          onChange={(e) => editor.updateBlock(block, { props: { tipo: e.target.value as typeof block.props.tipo } })}
        >
          {Object.entries(ALERTA_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <div className="bk-alerta-text" ref={contentRef} />
      </div>
    ),
  },
);

// props.legacy remains the sole source of truth for structured legacy blocks.
export const Legado = createReactBlockSpec(
  { type: 'legado', propSchema: { tipo: { default: '' }, legacy: { default: '' } }, content: 'none' },
  {
    render: ({ block, editor }) => <LegadoEditor
      legacy={block.props.legacy} blockId={block.id} editable={editor.isEditable && block.props.tipo !== 'pagina'}
      onChange={changes => {
        // Read the latest block: an upload can finish after other fields have changed.
        const latest = editor.getBlock(block.id);
        if (!editor.isEditable || latest?.type !== 'legado' || latest.props.tipo === 'pagina') return;
        const legacy = patchLegacyBlock(latest.props.legacy, changes);
        if (legacy !== latest.props.legacy) editor.updateBlock(latest, { props: { legacy } });
      }}
    />,
  },
);

const hexColor = createReactStyleSpec(
  { type: 'hexColor', propSchema: 'string' },
  { render: ({ value, contentRef }) => <span style={{ color: validHexColor(value) }} ref={contentRef} /> },
);

export const schema = BlockNoteSchema.create({
  blockSpecs: {
    ...defaultBlockSpecs,
    // Conserva el original al cargar el documento, sin sustituir el comportamiento de BlockNote.
    paragraph: {
      ...defaultBlockSpecs.paragraph,
      config: {
        ...defaultBlockSpecs.paragraph.config,
        propSchema: { ...defaultBlockSpecs.paragraph.config.propSchema, legacy: { default: '' } },
      },
    },
    heading: {
      ...defaultBlockSpecs.heading,
      config: {
        ...defaultBlockSpecs.heading.config,
        propSchema: { ...defaultBlockSpecs.heading.config.propSchema, legacy: { default: '' } },
      },
    },
    paso: Paso(), alerta: Alerta(), legado: Legado(),
  },
  styleSpecs: { ...defaultStyleSpecs, hexColor },
});
export type ManualEditor = typeof schema.BlockNoteEditor;

export function customSlashItems(editor: ManualEditor): DefaultReactSuggestionItem[] {
  return [
    {
      title: 'Paso', subtext: 'Paso numerado con descripción', aliases: ['paso', 'step'], group: 'Manual',
      icon: <span className="slash-ico">1</span>,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: 'paso' }),
    },
    {
      title: 'Alerta', subtext: 'Aviso de información, advertencia o peligro', aliases: ['alerta', 'aviso', 'warning'], group: 'Manual',
      icon: <span className="slash-ico">!</span>,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: 'alerta', props: { tipo: 'advertencia' } }),
    },
    ...(Object.keys(LEGACY_LABELS) as EditableLegacyType[]).map(tipo => ({
      title: LEGACY_LABELS[tipo], subtext: `Insertar ${LEGACY_LABELS[tipo].toLowerCase()}`, aliases: [tipo], group: 'Manual',
      icon: <span className="slash-ico" aria-hidden="true">+</span>,
      onItemClick: () => {
        if (editor.isEditable) insertOrUpdateBlockForSlashMenu(editor, newLegacyBlock(tipo, editor.document.length));
      },
    })),
  ];
}
