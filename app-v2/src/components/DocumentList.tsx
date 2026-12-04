import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../lib/supabase';
import { estadoInfo } from '../lib/estado';
import { canManage, createDocument, documentError, listDocuments, renameDocument, type DocumentKind, type DocumentRow, type DocumentView } from '../lib/documentos';
import { InlineTitle } from './InlineTitle';
import { DocumentActions } from './DocumentActions';

const EMPTY_ROWS: DocumentRow[] = [];
interface Props { kind: DocumentKind; role: string | null; userId: string; canWrite: boolean; demo?: boolean; demoRows?: DocumentRow[] }
export function DocumentList({ kind, role, userId, canWrite, demo = false, demoRows = EMPTY_ROWS }: Props) {
  const [view, setView] = useState<DocumentView>('activos'), [rows, setRows] = useState<DocumentRow[] | null>(null);
  const [loadedView, setLoadedView] = useState<DocumentView>('activos');
  const [error, setError] = useState(''), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true);
  const request = useRef({ version: 0 }).current;
  const effectiveView = view === 'en_revision' && role !== 'admin' ? 'activos' : view;
  const manual = kind === 'manuales';
  const refresh = useCallback(async () => {
    const current = ++request.version;
    setLoading(true);
    try {
      const next = demo ? demoRows.filter(r => effectiveView === 'activos' ? r.estado !== 'papelera' && r.estado !== 'plantilla' : r.estado === effectiveView) : await listDocuments(sb, kind, effectiveView);
      if (current === request.version) { setRows(next); setLoadedView(effectiveView); setError(''); }
    } catch (err) {
      if (current === request.version) { setRows(null); setError(documentError(err, manual ? 'cargar los manuales' : 'cargar las tablas')); }
      throw err;
    } finally { if (current === request.version) setLoading(false); }
  }, [demo, demoRows, kind, effectiveView, manual, request]);
  useEffect(() => {
    void refresh().catch(() => {});
    return () => { ++request.version; };
  }, [refresh, request]);
  async function create() {
    if (busy || !canWrite || demo) return;
    setBusy(true); setError('');
    try {
      const id = await createDocument(sb, kind, userId, role);
      // El INSERT ya está confirmado: conservamos su id aunque falle la recarga de la lista.
      await refresh().catch(() => {});
      location.hash = `${manual ? 'manual' : 'tabla'}-${encodeURIComponent(id)}`;
    } catch (err) { setError(documentError(err, manual ? 'crear el manual' : 'crear la tabla')); }
    finally { setBusy(false); }
  }
  return <main className="main">
    <header className="bar">
      <h1 tabIndex={-1}>{manual ? 'Mis manuales' : 'Tablas'}</h1>
      <div className="row">
        <a className="btn ghost" href="../index.html">Abrir la app actual</a>
        {canWrite && !demo && <button className="btn" disabled={busy || loading} onClick={() => void create()}>{manual ? 'Nuevo manual' : 'Nueva tabla'}</button>}
      </div>
    </header>
    <div className="row" role="group" aria-label={manual ? 'Filtrar manuales' : 'Filtrar tablas'}>
      <button className="btn ghost" aria-pressed={effectiveView === 'activos'} disabled={busy} onClick={() => setView('activos')}>Activos</button>
      <button className="btn ghost" aria-pressed={effectiveView === 'papelera'} disabled={busy} onClick={() => setView('papelera')}>Papelera</button>
      {manual && role === 'admin' && <button className="btn ghost" aria-pressed={effectiveView === 'en_revision'} disabled={busy} onClick={() => setView('en_revision')}>Pendientes de revisión</button>}
      <button className="btn ghost" disabled={loading || busy} onClick={() => void refresh().catch(() => {})}>Actualizar</button>
    </div>
    {demo && <p className="muted">Demostración local. La gestión de documentos requiere una sesión.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {loading && <p role="status">Cargando {manual ? 'manuales' : 'tablas'}…</p>}
    {!loading && rows?.length === 0 && <div className="empty"><h2>{effectiveView === 'papelera' ? 'La papelera está vacía' : effectiveView === 'en_revision' ? 'No hay manuales pendientes de revisión' : manual ? 'Aún no hay manuales' : 'Aún no hay tablas'}</h2></div>}
    {loadedView === effectiveView && rows && rows.length > 0 && <ul className={manual ? 'cards' : 'table-list'}>{rows.map(row => {
      const state = estadoInfo(row.estado), date = row.updated_at ? new Date(row.updated_at) : null;
      const allowed = canWrite && !demo && canManage(role, userId, row);
      return <li key={row.id} className={manual ? 'card' : 'document-table-row'}>
        {manual && <div className="thumb" aria-hidden="true"><b /></div>}
        <h2>{effectiveView === 'papelera' ? row.titulo || 'Sin título' : <a className="card-link" href={`#${manual ? 'manual' : 'tabla'}-${encodeURIComponent(row.id)}`}>{row.titulo || 'Sin título'}</a>}</h2>
        <span className={`pill ${state.tono}`}>{state.label}</span>
        <div className="meta">{row.empresa && <span>{row.empresa}</span>}{date && !Number.isNaN(date.valueOf()) && <span>{date.toLocaleDateString('es-ES')}</span>}</div>
        <InlineTitle title={row.titulo} canWrite={allowed} onSave={async title => { await renameDocument(sb, kind, row.id, title); await refresh(); }} />
        <DocumentActions kind={kind} row={row} role={role} userId={userId} canWrite={allowed} refresh={refresh} />
      </li>;
    })}</ul>}
  </main>;
}
