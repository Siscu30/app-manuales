// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { DocumentList } from './DocumentList';
import { DocumentHeader } from './DocumentHeader';
import { DocumentDialog } from './DocumentDialog';
import { fakeDocuments } from '../test/documentClient';
import type { DocumentKind, DocumentRow } from '../lib/documentos';

const db = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('../lib/supabase', () => ({ sb: { from: db.from } }));
let host: HTMLDivElement, root: Root, fake: ReturnType<typeof fakeDocuments>;
const row: DocumentRow = { id: 'doc', titulo: 'Manual <original>', estado: 'borrador', updated_at: null, user_id: 'author', created_by: 'creator' };
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  fake = fakeDocuments([row]); db.from.mockImplementation(fake.client.from);
  // happy-dom no implementa el top layer ni el comportamiento nativo de <dialog>.
  vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
    this.open = true; this.querySelector<HTMLElement>('[autofocus],button')?.focus();
  });
  vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (this: HTMLDialogElement) { this.open = false; });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });
async function mount(role: string | null = 'editor', kind: DocumentKind = 'manuales', userId = 'author') {
  await act(async () => root.render(<DocumentList kind={kind} role={role} userId={userId} canWrite={role === 'admin' || role === 'editor'} />));
}
function button(name: string, scope: ParentNode = host) {
  const found = [...scope.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === name);
  if (!found) throw new Error(`No se encontró ${name}`);
  return found;
}
async function click(element: HTMLElement) { await act(async () => { element.focus(); element.click(); }); }
async function input(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit(scope: ParentNode = host) { await act(async () => { scope.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); }

test.each(['visualizador', null, 'unknown'])('oculta creación y mutaciones para rol %s incluso en papelera', async role => {
  fake.rows.push({ ...row, id: 'trash', estado: 'papelera' });
  await mount(role);
  expect(host.querySelector('a')?.textContent).toBe('Abrir la app actual');
  expect(host.textContent).not.toContain('Nuevo manual'); expect(host.textContent).not.toContain('Cambiar título'); expect(host.textContent).not.toContain('Enviar a revisión');
  expect(host.textContent).not.toContain('Mover a papelera'); expect(host.textContent).not.toContain('Pendientes de revisión');
  await click(button('Papelera'));
  expect(host.textContent).toContain(row.titulo); expect(host.textContent).not.toContain('Restaurar'); expect(host.textContent).not.toContain('Eliminar definitivamente');
  expect(fake.writes).toEqual([]);
});

test('editor gestiona filas propias por user_id o created_by; admin gestiona todas', async () => {
  fake.rows.push({ ...row, id: 'foreign', titulo: 'Ajeno', user_id: 'other', created_by: 'other' });
  await mount('editor'); expect(host.querySelectorAll('[aria-label^="Cambiar título"]').length).toBe(1);
  await mount('editor', 'manuales', 'creator'); expect(host.querySelectorAll('[aria-label^="Cambiar título"]').length).toBe(1);
  await mount('admin'); expect(host.querySelectorAll('[aria-label^="Cambiar título"]').length).toBe(2);
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('crea %s, refresca y abre el id recibido', async kind => {
  await mount('editor', kind);
  await click(button(kind === 'manuales' ? 'Nuevo manual' : 'Nueva tabla'));
  expect(fake.writes).toHaveLength(1); expect(fake.writes[0].method).toBe('insert');
  expect(location.hash).toBe(kind === 'manuales' ? '#manual-new-id' : '#tabla-new-id');
  expect(host.textContent).toContain(kind === 'manuales' ? 'Nuevo manual' : 'Nueva tabla');
  expect(fake.calls.filter(c => c.method === 'order')).toHaveLength(2);
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('renombra inline %s y muestra el título leído del servidor', async kind => {
  await mount('editor', kind); await click(button('Cambiar título'));
  expect(document.activeElement).toBe(host.querySelector('input'));
  await input(host.querySelector('input')!, 'Nuevo título'); await submit();
  expect(fake.writes[0].payload).toEqual({ titulo: 'Nuevo título', updated_at: expect.any(String) });
  expect(host.querySelector('h2')?.textContent).toBe('Nuevo título');
  expect(document.activeElement).toBe(button('Cambiar título'));
});

test('una creación confirmada abre su id aunque la recarga de la lista falle', async () => {
  await mount(); fake.state.readError = { message: 'offline' };
  await click(button('Nuevo manual'));
  expect(fake.writes).toHaveLength(1); expect(location.hash).toBe('#manual-new-id');
  expect(host.textContent).not.toContain('No se pudo crear');
});

test('Esc cancela el título sin escribir y devuelve el foco', async () => {
  await mount(); await click(button('Cambiar título'));
  await input(host.querySelector('input')!, 'Descartado');
  await act(async () => { host.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(host.querySelector('input')).toBeNull(); expect(fake.writes).toHaveLength(0);
  expect(document.activeElement).toBe(button('Cambiar título'));
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('mueve a papelera y restaura %s a borrador', async kind => {
  await mount('editor', kind); expect(host.textContent).not.toContain('Eliminar definitivamente');
  await click(button('Mover a papelera')); expect(host.textContent).not.toContain(row.titulo);
  await click(button('Papelera')); expect(host.textContent).toContain(row.titulo);
  expect(host.querySelector('a[href^="#manual-"]')).toBeNull();
  await click(button('Restaurar')); expect(host.textContent).toContain('La papelera está vacía');
  await click(button('Activos')); expect(host.textContent).toContain('Borrador');
  expect(fake.writes.map(w => w.payload)).toEqual([{ estado: 'papelera' }, { estado: 'borrador' }]);
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('confirmación de borrado de %s: título escapado, Cancelar, Esc, confirmar', async kind => {
  fake.rows[0].estado = 'papelera'; await mount('editor', kind); await click(button('Papelera'));
  const trigger = button('Eliminar definitivamente'); await click(trigger);
  let dialog = host.querySelector('dialog')!;
  expect(dialog.open).toBe(true); expect(dialog.textContent).toContain('«Manual <original>»'); expect(dialog.querySelector('original')).toBeNull();
  expect(dialog.getAttribute('aria-labelledby')).toBeTruthy(); expect(dialog.getAttribute('aria-describedby')).toBeTruthy();
  expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
  await click(button('Cancelar', dialog)); expect(host.querySelector('dialog')).toBeNull(); expect(document.activeElement).toBe(trigger); expect(fake.writes).toHaveLength(0);
  await click(trigger); dialog = host.querySelector('dialog')!;
  await act(async () => { dialog.dispatchEvent(new Event('cancel', { cancelable: true })); });
  expect(host.querySelector('dialog')).toBeNull(); expect(fake.writes).toHaveLength(0);
  await click(trigger); await submit(host.querySelector('dialog')!);
  expect(fake.writes).toEqual([{ table: kind, method: 'delete' }]); expect(host.textContent).toContain('La papelera está vacía');
  expect(document.activeElement).toBe(host.querySelector('h1'));
});

test('RLS durante el borrado conserva documento y diálogo y permite reintentar', async () => {
  fake.rows[0].estado = 'papelera'; await mount(); await click(button('Papelera')); await click(button('Eliminar definitivamente'));
  fake.state.error = { code: '42501', message: 'row-level security' };
  await submit(host.querySelector('dialog')!);
  expect(host.querySelector('dialog')?.textContent).toContain('No tienes permiso para eliminar definitivamente');
  expect(fake.rows).toHaveLength(1);
  fake.state.error = null; await submit(host.querySelector('dialog')!);
  expect(fake.rows).toHaveLength(0); expect(host.querySelector('dialog')).toBeNull();
});

test('enviar a revisión refresca el estado; controles admin aparecen solo para admin', async () => {
  await mount(); await click(button('Enviar a revisión'));
  expect(host.textContent).toContain('En revisión'); expect(host.textContent).not.toContain('Enviar a revisión');
  expect(host.textContent).not.toContain('Publicar'); expect(host.textContent).not.toContain('Rechazar');
  await mount('admin'); await click(button('Pendientes de revisión'));
  expect(host.textContent).toContain(row.titulo); await click(button('Publicar'));
  expect(host.textContent).toContain('No hay manuales pendientes');
  await click(button('Activos')); expect(host.textContent).toContain('Publicado');
  expect(fake.writes.map(w => w.payload)).toEqual([{ estado: 'en_revision' }, { estado: 'publicado' }]);
});

test('rechazo recoge comentario en diálogo y lo muestra al autor', async () => {
  fake.rows[0].estado = 'en_revision'; await mount('admin'); await click(button('Rechazar'));
  await input(host.querySelector('textarea')!, 'Revisar <paso 2>'); await submit(host.querySelector('dialog')!);
  expect(fake.writes[0].payload).toEqual({ estado: 'rechazado', revision_comment: 'Revisar <paso 2>' });
  await mount('editor'); expect(host.textContent).toContain('Motivo del rechazo: Revisar <paso 2>');
  expect(host.querySelector('paso')).toBeNull(); expect(host.textContent).toContain('Enviar a revisión');
});

test('RLS en acciones y título no cambia el estado visible; refresco fallido no anuncia éxito', async () => {
  await mount(); fake.state.error = { code: '42501', message: 'denied' };
  await click(button('Mover a papelera')); expect(host.textContent).toContain('No tienes permiso para mover'); expect(host.textContent).toContain(row.titulo);
  await click(button('Cambiar título')); await input(host.querySelector('input')!, 'Prohibido'); await submit();
  expect(host.querySelector('h2')?.textContent).toBe(row.titulo); expect(host.textContent).toContain('No tienes permiso para cambiar');
  fake.state.error = null; fake.state.readError = { message: 'offline' };
  await click(button('Cancelar')); await click(button('Mover a papelera'));
  expect(host.textContent).toContain('No se pudo'); expect(host.querySelectorAll('li')).toHaveLength(0);
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('cabecera de %s renombra solo metadatos y refresca', async kind => {
  function Header() {
    return <DocumentHeader kind={kind} row={row} role="editor" userId="author" canWrite demo={false} onRefresh={next => { expect(next.titulo).toBe('En cabecera'); }} />;
  }
  await act(async () => root.render(<Header />));
  await click(button('Cambiar título')); await input(host.querySelector('input')!, 'En cabecera'); await submit();
  expect(fake.writes).toEqual([{ table: kind, method: 'update', payload: { titulo: 'En cabecera', updated_at: expect.any(String) } }]);
  expect(fake.calls.filter(c => c.method === 'select')).toHaveLength(2);
});

test('revocar rol mientras un diálogo está abierto elimina los controles', async () => {
  fake.rows[0].estado = 'papelera'; await mount(); await click(button('Papelera')); await click(button('Eliminar definitivamente'));
  await mount('visualizador'); expect(host.querySelector('dialog')).toBeNull(); expect(fake.writes).toHaveLength(0);
});

test.each<DocumentKind>(['manuales', 'tablas_interactivas'])('borrar desde la cabecera de %s vuelve a la lista sin releer el documento eliminado', async kind => {
  fake.rows[0].estado = 'papelera';
  await act(async () => root.render(<DocumentHeader kind={kind} row={{ ...row, estado: 'papelera' }} role="editor" userId="author" canWrite demo={false} onRefresh={() => { throw new Error('No debe refrescar el documento eliminado'); }} />));
  await click(button('Eliminar definitivamente')); await submit(host.querySelector('dialog')!);
  expect(fake.rows).toHaveLength(0); expect(host.querySelector('dialog')).toBeNull();
  expect(location.hash).toBe(kind === 'manuales' ? '#manuales' : '#tablas');
  expect(fake.calls.filter(c => c.method === 'select')).toHaveLength(1);
});

test('diálogo pendiente bloquea envío duplicado y permite cerrar con Esc', async () => {
  let finish: () => void = () => {};
  const confirm = vi.fn(() => new Promise<void>(resolve => { finish = resolve; })), close = vi.fn();
  await act(async () => root.render(<DocumentDialog title="Pendiente" onConfirm={confirm} onClose={close} />));
  await submit(host.querySelector('dialog')!); await submit(host.querySelector('dialog')!);
  expect(confirm).toHaveBeenCalledTimes(1); expect(button('Eliminar definitivamente').disabled).toBe(true);
  await act(async () => { host.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })); });
  expect(close).toHaveBeenCalledTimes(1); await act(async () => finish());
});
