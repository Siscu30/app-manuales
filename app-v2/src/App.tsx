import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { sb } from './lib/supabase';
import { DocumentList } from './components/DocumentList';
import type { DocumentRow } from './lib/documentos';
import { useThemePrefs } from './theme/useThemePrefs';
import { ThemePicker } from './components/ThemePicker';
import { Login } from './components/Login';

// El editor (BlockNote) pesa bastante: se descarga solo al abrir un manual.
const EditorManual = lazy(() => import('./manual/EditorManual').then((m) => ({ default: m.EditorManual })));
const EditorTabla = lazy(() => import('./tablas/EditorTabla').then(m => ({ default: m.EditorTabla })));
const Tablas = lazy(() => import('./tablas/Tablas').then(m => ({ default: m.Tablas })));
// Modo demostración SOLO en desarrollo (?demo): datos de ejemplo, sin sesión ni red. Vite lo
// elimina de la compilación de producción porque import.meta.env.DEV es false.
const DEMO = import.meta.env.DEV && new URLSearchParams(location.search).has('demo');
const DEMO_ROWS: DocumentRow[] = [
  { id: '1', titulo: 'Central AX PRO: instalación', empresa: 'Seguridad Norte', estado: 'publicado', updated_at: '2026-11-18T10:00:00Z' },
  { id: '2', titulo: 'Detector PIR exterior: ajuste de zona', empresa: 'Seguridad Norte', estado: 'en_revision', updated_at: '2026-11-17T09:00:00Z' },
  { id: '3', titulo: 'Cámara IP: alta en el NVR', empresa: null, estado: 'borrador', updated_at: '2026-11-15T12:00:00Z' },
  { id: '4', titulo: 'Checklist de puesta en marcha', empresa: 'Instalaciones Sur', estado: 'publicado', updated_at: '2026-11-04T08:00:00Z' },
  { id: '5', titulo: 'Mantenimiento anual de baterías', empresa: null, estado: 'x"><img src=x onerror=alert(1)>', updated_at: '2026-10-20T08:00:00Z' },
];
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const { prefs, update, mode } = useThemePrefs(DEMO ? null : session?.user.id ?? null);

  useEffect(() => {
    if (DEMO) { setSession({ user: { id: 'demo' } } as Session); return; }
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Rol solo desde el servidor (get_my_role). Sin rol o con error: solo lectura (restrictivo por defecto).
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    if (DEMO) { setRole('editor'); return; }
    if (!session) { setRole(null); return; }
    let active = true;
    setRole(null);
    sb.rpc('get_my_role').then(({ data, error }) => { if (active) setRole(error ? null : (data as string | null)); });
    return () => { active = false; };
  }, [session]);
  const canWrite = role === 'admin' || role === 'editor';

  // Ruta mínima por hash: #manual-<id> abre el editor; cualquier otro valor, la lista.
  const [route, setRoute] = useState(() => location.hash);
  const tableGuard = useRef<(() => Promise<boolean>) | null>(null);
  const registerGuard = useCallback((guard: (() => Promise<boolean>) | null) => { tableGuard.current = guard; }, []);
  useEffect(() => {
    const on = async () => {
      const next = location.hash;
      if (next === route) return;
      if (tableGuard.current && !await tableGuard.current()) { location.hash = route; return; }
      if (location.hash === next) setRoute(next);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, [route]);
  const manualId = route.startsWith('#manual-') ? decodeURIComponent(route.slice(8)) : null;
  const tablaId = route.startsWith('#tabla-') ? decodeURIComponent(route.slice(7)) : null;
  const isTablas = route === '#tablas' || tablaId !== null;

  if (session === undefined) return null;
  if (!session) return <Login />;

  return (
    <div className="shell">
      <nav className="side" aria-label="Secciones">
        <div className="logo"><i aria-hidden="true" />Manualia</div>
        <a className={`nav${isTablas ? '' : ' on'}`} href="#manuales" aria-current={isTablas ? undefined : 'page'}>Mis manuales</a>
        <a className={`nav${isTablas ? ' on' : ''}`} href="#tablas" aria-current={isTablas ? 'page' : undefined}>Tablas</a>
        <a className="nav" href="../index.html">Plantillas <small>próximamente</small></a>
        <div className="side-foot">
          <p className="side-label">Apariencia</p>
          <ThemePicker prefs={prefs} onChange={update} />
          <button className="btn ghost" onClick={() => sb.auth.signOut()}>Cerrar sesión</button>
        </div>
      </nav>
      {isTablas ? <Suspense fallback={<main className="main"><p role="status">Cargando tablas…</p></main>}>
        {tablaId ? <EditorTabla key={`${session.user.id}:${tablaId}`} id={tablaId} demo={DEMO} canWrite={canWrite} role={role} userId={session.user.id} registerGuard={registerGuard} /> : <Tablas key={session.user.id} demo={DEMO} canWrite={canWrite} role={role} userId={session.user.id} />}
      </Suspense> : manualId
        ? (
          <Suspense fallback={<main className="main"><p className="muted">Cargando el editor…</p></main>}>
            <EditorManual key={`${session.user.id}:${manualId}`} id={manualId} demo={DEMO} canWrite={canWrite} role={role} userId={session.user.id} mode={mode} onBack={() => { location.hash = 'manuales'; }} />
          </Suspense>
        )
        : <DocumentList key={session.user.id} kind="manuales" role={role} userId={session.user.id} canWrite={canWrite} demo={DEMO} demoRows={DEMO_ROWS} />}
    </div>
  );
}
