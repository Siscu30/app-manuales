import type { SupabaseClient } from '@supabase/supabase-js';

// El cliente solo decide qué controles mostrar. Supabase aplica los permisos reales con RLS.
export type DocumentClient = Pick<SupabaseClient, 'from'>;
export type DocumentKind = 'manuales' | 'tablas_interactivas';
export type DocumentView = 'activos' | 'papelera' | 'en_revision';
export interface DocumentRow {
  id: string;
  titulo: string | null;
  estado: string | null;
  updated_at: string | null;
  empresa?: string | null;
  user_id?: string | null;
  created_by?: string | null;
  revision_comment?: string | null;
}

export function canManage(role: string | null, userId: string, row: DocumentRow) {
  return role === 'admin' || (role === 'editor' && (row.user_id === userId || row.created_by === userId));
}

export function documentError(error: unknown, action: string) {
  const e = error as { code?: string; message?: string; status?: number } | null;
  if (e?.code === '42501' || e?.code === 'PGRST116' || e?.status === 403 || /row.level security|permission denied|policy|no tienes permiso/i.test(e?.message ?? '')) {
    return `No tienes permiso para ${action}, o el documento ya no está disponible en ese estado.`;
  }
  return `No se pudo ${action}. Comprueba la conexión y vuelve a intentarlo.`;
}

const columns = (kind: DocumentKind) => 'id,titulo,estado,updated_at,user_id,created_by' + (kind === 'manuales' ? ',empresa,revision_comment' : '');

export async function listDocuments(client: DocumentClient, kind: DocumentKind, view: DocumentView) {
  let query = client.from(kind).select(columns(kind));
  if (view === 'papelera' || view === 'en_revision') query = query.eq('estado', view);
  else {
    query = query.neq('estado', 'papelera');
    if (kind === 'manuales') query = query.neq('estado', 'plantilla');
  }
  const { data, error } = await query.order('updated_at', { ascending: false }).returns<DocumentRow[]>();
  if (error) throw error;
  return data ?? [];
}

export async function getDocument(client: DocumentClient, kind: DocumentKind, id: string) {
  const { data, error } = await client.from(kind).select(columns(kind)).eq('id', id).single().returns<DocumentRow>();
  if (error) throw error;
  return data;
}

export function initialTableContent(makeId = () => crypto.randomUUID()) {
  const colA = makeId(), colB = makeId();
  return {
    schemaVersion: 2,
    columns: [
      { id: colA, type: 'texto', label: 'Columna', align: 'left', headerColor: '#1B3A4B', headerTextColor: '#ffffff' },
      { id: colB, type: 'estado-ciclico', label: 'Estado', align: 'center', headerColor: '#E8622A', headerTextColor: '#ffffff', states: [
        { value: 'Sí', icon: '', bg: '#DCFCE7', color: '#16A34A' },
        { value: 'No', icon: '', bg: '#F1F5F9', color: '#64748B' },
        { value: '—', icon: '', bg: '#F1F5F9', color: '#94A3B8' },
      ] },
    ],
    rows: [{ id: makeId(), values: { [colA]: 'Fila 1', [colB]: 0 } }],
    reglas: [], legend: '',
  };
}

export async function createDocument(client: DocumentClient, kind: DocumentKind, userId: string, role: string | null, now = new Date().toISOString()) {
  const payload = {
    titulo: kind === 'manuales' ? 'Nuevo manual' : 'Nueva tabla',
    ...(kind === 'manuales' ? { empresa: '' } : {}),
    color: '#2563EB',
    contenido: kind === 'manuales' ? [] : initialTableContent(),
    estado: kind === 'manuales' && role === 'admin' ? 'publicado' : 'borrador',
    updated_at: now, user_id: userId, created_by: userId,
  };
  const { data, error } = await client.from(kind).insert(payload).select('id').single();
  if (error) throw error;
  return data.id as string;
}

// select().single() detecta también UPDATE/DELETE sin filas (RLS o documento obsoleto).
async function updateDocument(client: DocumentClient, kind: DocumentKind, id: string, payload: Record<string, unknown>, expectedState?: string) {
  let query = client.from(kind).update(payload).eq('id', id);
  if (expectedState) query = query.eq('estado', expectedState);
  const { error } = await query.select('id').single();
  if (error) throw error;
}

export function renameDocument(client: DocumentClient, kind: DocumentKind, id: string, title: string, now = new Date().toISOString()) {
  return updateDocument(client, kind, id, { titulo: title.trim() || 'Sin título', updated_at: now });
}
export function trashDocument(client: DocumentClient, kind: DocumentKind, id: string) {
  return updateDocument(client, kind, id, { estado: 'papelera' });
}
export function restoreDocument(client: DocumentClient, kind: DocumentKind, id: string) {
  return updateDocument(client, kind, id, { estado: 'borrador' }, 'papelera');
}
export function sendForReview(client: DocumentClient, id: string) {
  return updateDocument(client, 'manuales', id, { estado: 'en_revision' });
}
export function publishDocument(client: DocumentClient, id: string) {
  return updateDocument(client, 'manuales', id, { estado: 'publicado' }, 'en_revision');
}
export function rejectDocument(client: DocumentClient, id: string, comment: string) {
  return updateDocument(client, 'manuales', id, { estado: 'rechazado', revision_comment: comment.trim() || null }, 'en_revision');
}
export async function deleteDocument(client: DocumentClient, kind: DocumentKind, id: string) {
  const { error } = await client.from(kind).delete().eq('id', id).eq('estado', 'papelera').select('id').single();
  if (error) throw error;
}
