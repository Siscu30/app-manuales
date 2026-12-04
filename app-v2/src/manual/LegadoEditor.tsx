import { useEffect, useId, useState, type ReactNode } from 'react';
import { iconKeys } from '../export/icons';
import { safeUrl } from '../tablas/safety';
import { validHexColor } from './richtext';
import { LEGACY_LABELS, parseLegacyBlock } from './legacyBlocks';
import { LegacyImage } from './LegacyImage';
import { LegacyVideo } from './LegacyVideo';

const text = (value: unknown) => typeof value === 'string' ? value : '';
const array = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const record = (value: unknown): Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const ALIGNMENTS = { left: 'Izquierda', center: 'Centro', right: 'Derecha' };
const LIST_ICONS = [...new Set(['check', 'cross', ...iconKeys])];

function Field({ label, value, onChange, multiline = false, validate, error, type = 'text', min, max }: {
  label: string; value: string; onChange: (value: string) => void; multiline?: boolean;
  validate?: (value: string) => boolean; error?: string; type?: string; min?: number; max?: number;
}) {
  const [draft, setDraft] = useState(value);
  const id = useId();
  useEffect(() => { setDraft(value); }, [value]);
  const invalid = !!validate && !validate(draft);
  const props = {
    id, value: draft, 'aria-invalid': invalid, 'aria-describedby': invalid ? `${id}-error` : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const next = event.target.value; setDraft(next);
      if ((!validate || validate(next)) && next !== value) onChange(next);
    },
  };
  return <label htmlFor={id}>{label}
    {multiline ? <textarea {...props} rows={4} spellCheck={false} /> : <input {...props} type={type} min={min} max={max} />}
    {invalid && <span id={`${id}-error`} className="bk-field-error" role="alert">{error}</span>}
  </label>;
}

function Choice({ label, value, options, onChange }: {
  label: string; value: string; options: Record<string, string>; onChange: (value: string) => void;
}) {
  return <label>{label}<select value={value} onChange={event => { if (event.target.value !== value) onChange(event.target.value); }}>
    {!Object.prototype.hasOwnProperty.call(options, value) && <option value={value}>{value || 'Sin definir'}</option>}
    {Object.entries(options).map(([key, title]) => <option value={key} key={key}>{title}</option>)}
  </select></label>;
}

function Action({ children, onClick, disabled = false, label }: { children: ReactNode; onClick: () => void; disabled?: boolean; label?: string }) {
  return <button type="button" onClick={onClick} disabled={disabled} aria-label={label}>{children}</button>;
}

interface Props {
  legacy: string; blockId: string; editable: boolean;
  onChange: (changes: Record<string, unknown>) => void;
}

export function LegadoEditor({ legacy, blockId, editable, onChange }: Props) {
  const original = parseLegacyBlock(legacy);
  if (!original) return <div className="bk-legado" contentEditable={false}>Bloque no disponible</div>;
  const b = original;
  if (b.type === 'pagina') return <div className="bk-pagina" contentEditable={false}><span>Página</span><strong>{text(b.nombre) || text(b.titulo) || 'Sin nombre'}</strong></div>;
  if (!Object.prototype.hasOwnProperty.call(LEGACY_LABELS, b.type)) return <div className="bk-legado" contentEditable={false}><strong>{b.type}</strong><span>Se conserva tal cual.</span></div>;

  const change = (patch: Record<string, unknown>) => { if (editable) onChange(patch); };
  const field = (key: string, label: string, multiline = false) => <Field label={label} value={text(b[key])} onChange={value => change({ [key]: value })} multiline={multiline} />;
  const alignment = (value: unknown, label: string, update: (value: string) => void) => <Choice label={label} value={text(value) || 'left'} options={ALIGNMENTS} onChange={update} />;
  const align = array(b.align);
  const alignColumn = (i: number, label: string) => alignment(align[i], label, value => {
    const next = Array.from({ length: Math.max(i + 1, align.length) }, (_, index) => align[index] ?? 'left');
    next[i] = value; change({ align: next });
  });
  let controls: ReactNode;
  switch (b.type) {
    case 'imagen': controls = <>
      <LegacyImage original={b} blockId={blockId} editable={editable} onChange={change} />
      {field('caption', 'Pie de imagen')}
      <Field label="Ancho (%)" value={text(b.width) || '100%'} validate={value => /^(?:[1-9]\d?|100)%$/.test(value)} error="Introduce un porcentaje entre 1% y 100%." onChange={width => change({ width })} />
    </>; break;
    case 'tabla': {
      const columns = array(b.columnas), rows = array(b.filas);
      controls = <>
        <div className="bk-table-scroll" role="region" aria-label="Editar tabla" tabIndex={0}><table style={{ minWidth: `${columns.length * 240 + 140}px` }}><colgroup>
          {columns.map((_, ci) => <col key={ci} />)}<col style={{ width: '140px' }} />
        </colgroup><thead><tr>
          {columns.map((column, ci) => <th key={ci} scope="col">
            <Field label={`Columna ${ci + 1}`} value={text(column)} onChange={value => change({ columnas: columns.map((col, i) => i === ci ? value : col) })} />
            <div className="bk-column-controls">
              {alignColumn(ci, `Alineación columna ${ci + 1}`)}
              <Action label={`Eliminar columna ${ci + 1}`} onClick={() => change({ columnas: columns.filter((_, i) => i !== ci), filas: rows.map(row => array(row).filter((_, i) => i !== ci)), align: align.filter((_, i) => i !== ci) })}>Eliminar</Action>
            </div>
          </th>)}<th scope="col">Filas</th>
        </tr></thead><tbody>{rows.map((row, ri) => <tr key={ri}>
          {columns.map((_, ci) => <td key={ci}><Field label={`Fila ${ri + 1}, columna ${ci + 1}`} value={text(array(row)[ci])} onChange={value => {
            const cells = [...array(row)]; cells[ci] = value;
            change({ filas: rows.map((r, i) => i === ri ? cells : r) });
          }} /></td>)}
          <td><Action onClick={() => change({ filas: rows.filter((_, i) => i !== ri) })}>Eliminar fila {ri + 1}</Action></td>
        </tr>)}</tbody></table></div>
        <div className="bk-legacy-actions">
          <Action onClick={() => change({ columnas: [...columns, `Columna ${columns.length + 1}`], filas: rows.map(row => [...array(row), '']), align: [...Array.from({ length: columns.length }, (_, i) => align[i] ?? 'left'), 'left'] })}>Añadir columna</Action>
          <Action onClick={() => change({ filas: [...rows, columns.map(() => '')] })} disabled={!columns.length}>Añadir fila</Action>
        </div>
      </>; break;
    }
    case 'lista': {
      const items = array(b.items);
      const update = (index: number, patch: Record<string, unknown>) => change({ items: items.map((item, i) => i === index ? { ...record(item), ...patch } : item) });
      const move = (from: number, to: number) => {
        const next = [...items]; [next[from], next[to]] = [next[to], next[from]]; change({ items: next });
      };
      controls = <>
        {items.map((item, i) => <div className="bk-legacy-row" key={i}>
          <Field label={`Elemento ${i + 1}`} value={text(record(item).texto)} onChange={texto => update(i, { texto })} />
          <Choice label={`Icono elemento ${i + 1}`} value={text(record(item).icono) || 'check'} options={Object.fromEntries(LIST_ICONS.map(key => [key, key]))} onChange={icono => update(i, { icono })} />
          {alignment(record(item).align, `Alineación elemento ${i + 1}`, value => update(i, { align: value }))}
          <div className="bk-legacy-actions">
            <Action disabled={i === 0} onClick={() => move(i, i - 1)}>Subir elemento {i + 1}</Action>
            <Action disabled={i === items.length - 1} onClick={() => move(i, i + 1)}>Bajar elemento {i + 1}</Action>
            <Action onClick={() => change({ items: items.filter((_, index) => index !== i) })}>Eliminar elemento {i + 1}</Action>
          </div>
        </div>)}
        <Action onClick={() => change({ items: [...items, { icono: 'check', texto: '', align: 'left' }] })}>Añadir elemento</Action>
      </>; break;
    }
    case 'video':
    case 'enlace': {
      const video = b.type === 'video';
      const path = video ? text(b.storagePath) : '';
      const linkVideo = video && !path && (!b.videoType || b.videoType === 'link' || b.videoType === 'youtube');
      const href = safeUrl(b.url);
      const allowed = (value: string) => !value || !!safeUrl(value) && (!video || /^https?:\/\//i.test(safeUrl(value)));
      controls = <>
        {path && <LegacyVideo path={path} />}
        {(!video || linkVideo) && <Field label={video ? 'URL del vídeo' : 'URL del enlace'} value={text(b.url)} validate={allowed} error={video ? 'Usa una URL http o https.' : 'Usa una URL http, https o mailto.'} onChange={url => change({ url })} />}
        {field('titulo', 'Título')}
        {video ? field('caption', 'Pie de vídeo') : field('descripcion', 'Descripción', true)}
        {(!video || linkVideo) && href && allowed(href) && <a href={href} target="_blank" rel="noopener noreferrer">Abrir {video ? 'vídeo' : 'enlace'}</a>}
      </>; break;
    }
    case 'flujos': {
      const rows = array(b.filas);
      controls = <>
        <div className="bk-flow-columns">{alignColumn(0, 'Alineación condición')}{alignColumn(1, 'Alineación acción')}</div>
        {rows.map((row, ri) => <div className="bk-legacy-row bk-flow-row" key={ri}>
          {(['condicion', 'accion'] as const).map(key => <Field key={key} label={`${key === 'condicion' ? 'Condición' : 'Acción'} ${ri + 1}`} value={text(record(row)[key])} onChange={value => change({ filas: rows.map((r, i) => i === ri ? { ...record(r), [key]: value } : r) })} />)}
          <Action onClick={() => change({ filas: rows.filter((_, i) => i !== ri) })}>Eliminar condición {ri + 1}</Action>
        </div>)}
        <Action onClick={() => change({ filas: [...rows, { condicion: '', accion: '' }] })}>Añadir condición</Action>
      </>; break;
    }
    case 'codigo': controls = <>{field('language', 'Lenguaje')}{field('code', 'Código', true)}</>; break;
    case 'icono': controls = <>
      <Choice label="Icono" value={text(b.iconKey)} options={Object.fromEntries(iconKeys.map(key => [key, key]))} onChange={iconKey => change({ iconKey })} />
      <Field label="Tamaño (px)" value={String(b.size ?? 48)} type="number" min={12} max={128} validate={value => /^\d+$/.test(value) && Number(value) >= 12 && Number(value) <= 128} error="El tamaño debe estar entre 12 y 128 píxeles." onChange={value => change({ size: Number(value) })} />
      <Field label="Color hexadecimal" value={text(b.color)} validate={value => !!validHexColor(value)} error="Usa un color hexadecimal como #2563EB o #abc." onChange={color => change({ color })} />
      {field('label', 'Etiqueta')}
      {alignment(b.align ?? 'center', 'Alineación del icono', align => change({ align }))}
    </>; break;
    case 'separador': controls = <hr />; break;
  }
  return <div className="bk-legado bk-legacy-editor" contentEditable={false}
    onKeyDown={event => event.stopPropagation()} onKeyUp={event => event.stopPropagation()} onKeyPress={event => event.stopPropagation()}
    onCopy={event => event.stopPropagation()} onCut={event => event.stopPropagation()} onPaste={event => event.stopPropagation()}>
    <fieldset disabled={!editable}>
      <legend>{LEGACY_LABELS[b.type as keyof typeof LEGACY_LABELS]}</legend>
      {controls}
    </fieldset>
  </div>;
}
