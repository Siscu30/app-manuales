import { useState } from 'react';
import { sb } from '../lib/supabase';
import { canManage, deleteDocument, documentError, publishDocument, rejectDocument, restoreDocument, sendForReview, trashDocument, type DocumentKind, type DocumentRow } from '../lib/documentos';
import { DocumentDialog } from './DocumentDialog';

interface Props { kind: DocumentKind; row: DocumentRow; role: string | null; userId: string; canWrite: boolean; refresh: () => Promise<void>; beforeMutation?: () => Promise<boolean>; afterDelete?: () => Promise<void> }
export function DocumentActions({ kind, row, role, userId, canWrite, refresh, beforeMutation, afterDelete }: Props) {
  const [dialog, setDialog] = useState<'delete' | 'reject' | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const allowed = canWrite && canManage(role, userId, row);
  const trash = row.estado === 'papelera';
  async function mutate(action: string, operation: () => Promise<void>, inDialog = false, reload = refresh) {
    setBusy(true); setError('');
    try {
      if (beforeMutation && !await beforeMutation()) throw new Error('No se pudieron guardar los cambios pendientes.');
      await operation(); await reload();
    }
    catch (err) {
      const message = documentError(err, action);
      if (inDialog) throw new Error(message);
      setError(message);
    } finally { setBusy(false); }
  }
  return <>
    {row.estado === 'rechazado' && row.revision_comment && <p className="revision-comment">Motivo del rechazo: {row.revision_comment}</p>}
    {allowed && <div className="document-actions row" role="group" aria-label={`Acciones de ${row.titulo || 'Sin título'}`}>
      {trash ? <>
        <button className="btn ghost" disabled={busy} onClick={() => void mutate('restaurar el documento', () => restoreDocument(sb, kind, row.id))}>Restaurar</button>
        <button className="btn ghost" disabled={busy} onClick={() => setDialog('delete')}>Eliminar definitivamente</button>
      </> : <>
        <button className="btn ghost" disabled={busy} onClick={() => void mutate('mover el documento a la papelera', () => trashDocument(sb, kind, row.id))}>Mover a papelera</button>
        {kind === 'manuales' && role === 'editor' && row.estado !== 'en_revision' && <button className="btn ghost" disabled={busy} onClick={() => void mutate('enviar el manual a revisión', () => sendForReview(sb, row.id))}>Enviar a revisión</button>}
        {kind === 'manuales' && role === 'admin' && row.estado === 'en_revision' && <>
          <button className="btn" disabled={busy} onClick={() => void mutate('publicar el manual', () => publishDocument(sb, row.id))}>Publicar</button>
          <button className="btn ghost" disabled={busy} onClick={() => setDialog('reject')}>Rechazar</button>
        </>}
      </>}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {allowed && dialog && (dialog === 'reject' || trash) && <DocumentDialog title={row.titulo || 'Sin título'} reject={dialog === 'reject'} onClose={() => setDialog(null)} onConfirm={comment => dialog === 'reject'
      ? mutate('rechazar el manual', () => rejectDocument(sb, row.id, comment), true)
      : mutate('eliminar definitivamente el documento', () => deleteDocument(sb, kind, row.id), true, afterDelete)} />}
  </>;
}
