import { vi } from 'vitest';
import type { DocumentKind, DocumentRow } from '../lib/documentos';

type Row = DocumentRow & Record<string, unknown>;
type ErrorResult = { code?: string; message: string };
export function fakeDocuments(initial: DocumentRow[] = []) {
  const rows: Row[] = initial.map(row => ({ ...row }));
  const calls: { table: string; method: string; args: unknown[] }[] = [];
  const writes: { table: string; method: string; payload?: Record<string, unknown> }[] = [];
  const state = { error: null as ErrorResult | null, readError: null as ErrorResult | null, beforeRead: null as (() => Promise<void>) | null };
  const from = vi.fn();
  from.mockImplementation((table: DocumentKind) => {
    let method = 'read', payload: Record<string, unknown> | undefined;
    let single = false;
    const filters: { key: string; value: unknown; exclude: boolean }[] = [];
    const record = (name: string, ...args: unknown[]) => calls.push({ table, method: name, args });
    async function result() {
      if (method === 'read') {
        if (state.beforeRead) await state.beforeRead();
        if (state.readError) return { data: null, error: state.readError };
      } else if (state.error) return { data: null, error: state.error };
      let found = rows.filter(row => filters.every(f => f.exclude ? row[f.key] !== f.value : row[f.key] === f.value));
      if (method === 'insert') {
        const row = { ...payload, id: 'new-id' } as Row;
        rows.push(row); found = [row];
      } else if (method === 'update') found.forEach(row => Object.assign(row, payload));
      else if (method === 'delete') found.forEach(row => rows.splice(rows.indexOf(row), 1));
      if (single && found.length !== 1) return { data: null, error: { code: 'PGRST116', message: '0 rows' } };
      return { data: single ? { ...found[0] } : found.map(row => ({ ...row })), error: null };
    }
    const query = {
      select: (cols: string) => { record('select', cols); return query; },
      eq: (key: string, value: unknown) => { record('eq', key, value); filters.push({ key, value, exclude: false }); return query; },
      neq: (key: string, value: unknown) => { record('neq', key, value); filters.push({ key, value, exclude: true }); return query; },
      order: (key: string, options: unknown) => { record('order', key, options); return query; },
      single: () => { single = true; return query; },
      returns: () => query,
      insert: (value: Record<string, unknown>) => { method = 'insert'; payload = value; writes.push({ table, method, payload }); return query; },
      update: (value: Record<string, unknown>) => { method = 'update'; payload = value; writes.push({ table, method, payload }); return query; },
      delete: () => { method = 'delete'; writes.push({ table, method }); return query; },
      then: (resolve: (value: Awaited<ReturnType<typeof result>>) => unknown, reject?: (error: unknown) => unknown) => result().then(resolve, reject),
    };
    return query;
  });
  return { client: { from }, rows, calls, writes, state };
}
