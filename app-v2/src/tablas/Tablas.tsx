import { DocumentList } from '../components/DocumentList';
import type { DocumentRow } from '../lib/documentos';
import './tablas.css';

const DEMO_ROWS: DocumentRow[] = [{ id: 'demo', titulo: 'Revisión de equipos', estado: 'borrador', updated_at: null }];
export function Tablas({ demo, canWrite, role, userId }: { demo: boolean; canWrite: boolean; role: string | null; userId: string }) {
  return <DocumentList kind="tablas_interactivas" demo={demo} demoRows={DEMO_ROWS} canWrite={canWrite} role={role} userId={userId} />;
}
