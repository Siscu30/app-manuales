import { describe, expect, test, vi } from 'vitest';
import { canManage, createDocument, deleteDocument, documentError, getDocument, initialTableContent, listDocuments, publishDocument, rejectDocument, renameDocument, restoreDocument, sendForReview, trashDocument, type DocumentKind } from './documentos';
import { fakeDocuments } from '../test/documentClient';

const row = { id: 'doc', titulo: 'Original', estado: 'borrador', updated_at: null, user_id: 'author', created_by: 'creator' };
const now = '2026-12-04T10:00:00.000Z';

test.each(['editor', 'admin'])('insert de manual: columnas y valores exactos de guardar/nuevoManual (%s)', async role => {
  const db = fakeDocuments();
  expect(await createDocument(db.client, 'manuales', 'author', role, now)).toBe('new-id');
  expect(db.writes).toEqual([{ table: 'manuales', method: 'insert', payload: {
    titulo: 'Nuevo manual', empresa: '', color: '#2563EB', contenido: [], estado: role === 'admin' ? 'publicado' : 'borrador', updated_at: now, user_id: 'author', created_by: 'author',
  } }]);
});

test('tabla inicial reproduce columnas, estados y primera fila legacy', () => {
  const id = vi.fn().mockReturnValueOnce('a').mockReturnValueOnce('b').mockReturnValueOnce('r');
  expect(initialTableContent(id)).toEqual({ schemaVersion: 2, columns: [
    { id: 'a', type: 'texto', label: 'Columna', align: 'left', headerColor: '#1B3A4B', headerTextColor: '#ffffff' },
    { id: 'b', type: 'estado-ciclico', label: 'Estado', align: 'center', headerColor: '#E8622A', headerTextColor: '#ffffff', states: [
      { value: 'Sí', icon: '', bg: '#DCFCE7', color: '#16A34A' }, { value: 'No', icon: '', bg: '#F1F5F9', color: '#64748B' }, { value: '—', icon: '', bg: '#F1F5F9', color: '#94A3B8' },
    ] },
  ], rows: [{ id: 'r', values: { a: 'Fila 1', b: 0 } }], reglas: [], legend: '' });
});

test('insert de tabla usa los mismos campos que el legado y mantiene borrador para admin', async () => {
  const db = fakeDocuments();
  await createDocument(db.client, 'tablas_interactivas', 'author', 'admin', now);
  const content = db.writes[0].payload!.contenido as ReturnType<typeof initialTableContent>;
  expect(db.writes).toEqual([{ table: 'tablas_interactivas', method: 'insert', payload: { titulo: 'Nueva tabla', color: '#2563EB', contenido: content, estado: 'borrador', updated_at: now, user_id: 'author', created_by: 'author' } }]);
  expect(content.columns).toHaveLength(2); expect(content.rows[0].values[content.columns[0].id]).toBe('Fila 1');
  expect(new Set([content.columns[0].id, content.columns[1].id, content.rows[0].id]).size).toBe(3);
});

describe.each<DocumentKind>(['manuales', 'tablas_interactivas'])('%s', kind => {
  test('renombrar solo actualiza titulo y updated_at', async () => {
    const db = fakeDocuments([row]);
    await renameDocument(db.client, kind, row.id, ' Renombrado ', now);
    expect(db.writes).toEqual([{ table: kind, method: 'update', payload: { titulo: 'Renombrado', updated_at: now } }]);
    expect(db.calls).toContainEqual({ table: kind, method: 'eq', args: ['id', row.id] });
    await renameDocument(db.client, kind, row.id, '  ', now);
    expect(db.writes[1].payload).toEqual({ titulo: 'Sin título', updated_at: now });
  });
  test('papelera y restauración usan exclusivamente estado; delete exige papelera en el servidor', async () => {
    const db = fakeDocuments([row]);
    await expect(deleteDocument(db.client, kind, row.id)).rejects.toMatchObject({ code: 'PGRST116' });
    expect(db.rows).toHaveLength(1);
    await trashDocument(db.client, kind, row.id);
    await restoreDocument(db.client, kind, row.id);
    expect(db.writes.slice(1).map(w => w.payload)).toEqual([{ estado: 'papelera' }, { estado: 'borrador' }]);
    await trashDocument(db.client, kind, row.id); await deleteDocument(db.client, kind, row.id);
    expect(db.rows).toHaveLength(0);
    expect(db.calls).toContainEqual({ table: kind, method: 'eq', args: ['estado', 'papelera'] });
  });
  test('listados filtran activos, papelera y plantillas sin leer contenido', async () => {
    const db = fakeDocuments([row, { ...row, id: 'trash', estado: 'papelera' }, { ...row, id: 'template', estado: 'plantilla' }]);
    expect((await listDocuments(db.client, kind, 'activos')).map(r => r.id)).toEqual(kind === 'manuales' ? ['doc'] : ['doc', 'template']);
    expect((await listDocuments(db.client, kind, 'papelera')).map(r => r.id)).toEqual(['trash']);
    expect(await getDocument(db.client, kind, 'doc')).toMatchObject(row);
    for (const call of db.calls.filter(c => c.method === 'select')) expect(call.args[0]).not.toMatch(/contenido/);
    expect(db.writes).toHaveLength(0);
  });
  test('propaga errores RLS y cero filas en renombrar', async () => {
    const db = fakeDocuments([row]); db.state.error = { code: '42501', message: 'row-level security' };
    await expect(renameDocument(db.client, kind, row.id, 'Prohibido', now)).rejects.toMatchObject({ code: '42501' });
    expect(db.rows[0].titulo).toBe('Original');
    db.state.error = null;
    await expect(renameDocument(db.client, kind, 'missing', 'No existe', now)).rejects.toMatchObject({ code: 'PGRST116' });
  });
});

test('revisión escribe payloads exactos del legado sin contenido ni autores', async () => {
  const db = fakeDocuments([row]);
  await sendForReview(db.client, row.id); await publishDocument(db.client, row.id);
  await sendForReview(db.client, row.id); await rejectDocument(db.client, row.id, ' Corrige el paso 2 ');
  await sendForReview(db.client, row.id); await rejectDocument(db.client, row.id, '  ');
  expect(db.writes.map(w => w.payload)).toEqual([{ estado: 'en_revision' }, { estado: 'publicado' }, { estado: 'en_revision' }, { estado: 'rechazado', revision_comment: 'Corrige el paso 2' }, { estado: 'en_revision' }, { estado: 'rechazado', revision_comment: null }]);
  expect(db.writes.every(w => w.table === 'manuales')).toBe(true);
  expect(await listDocuments(db.client, 'manuales', 'en_revision')).toEqual([]);
  await expect(publishDocument(db.client, row.id)).rejects.toMatchObject({ code: 'PGRST116' });
});

test.each([
  ['admin', 'other', true], ['editor', 'author', true], ['editor', 'creator', true], ['editor', 'other', false], ['visualizador', 'author', false], [null, 'author', false], ['unknown', 'author', false],
])('controles según rol %s y usuario %s', (role, user, allowed) => expect(canManage(role as string | null, user as string, row)).toBe(allowed));

test.each([{ code: '42501' }, { code: 'PGRST116' }, { status: 403 }, { message: 'new row violates row-level security policy' }])('errores de permisos en español: %j', error => {
  expect(documentError(error, 'eliminar el documento')).toContain('No tienes permiso para eliminar el documento');
});
test('error de red permite reintentar sin exponer texto técnico', () => expect(documentError(new Error('secret technical text'), 'cambiar el título')).toBe('No se pudo cambiar el título. Comprueba la conexión y vuelve a intentarlo.'));
