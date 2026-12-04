import { sb } from '../lib/supabase';
import { canManage, getDocument, renameDocument, type DocumentKind, type DocumentRow } from '../lib/documentos';
import { estadoInfo } from '../lib/estado';
import { InlineTitle } from './InlineTitle';
import { DocumentActions } from './DocumentActions';

interface Props {
  kind: DocumentKind; row: DocumentRow; role: string | null; userId: string; canWrite: boolean; demo: boolean;
  onRefresh: (row: DocumentRow) => void; beforeMutation?: () => Promise<boolean>;
}
export function DocumentHeader({ kind, row, role, userId, canWrite, demo, onRefresh, beforeMutation }: Props) {
  const state = estadoInfo(row.estado), allowed = canWrite && !demo && canManage(role, userId, row);
  async function refresh() { onRefresh(await getDocument(sb, kind, row.id)); }
  return <div className="document-header">
    <div className="editor-head"><h1 tabIndex={-1}>{row.titulo || 'Sin título'}</h1><span className={`pill ${state.tono}`}>{state.label}</span></div>
    <InlineTitle title={row.titulo} canWrite={allowed} onSave={async title => {
      if (beforeMutation && !await beforeMutation()) throw new Error('No se pudieron guardar los cambios pendientes.');
      await renameDocument(sb, kind, row.id, title); await refresh();
    }} />
    <DocumentActions kind={kind} row={row} role={role} userId={userId} canWrite={allowed} refresh={refresh} beforeMutation={beforeMutation} afterDelete={async () => { location.hash = kind === 'manuales' ? 'manuales' : 'tablas'; }} />
  </div>;
}
