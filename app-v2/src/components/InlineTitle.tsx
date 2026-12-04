import { useEffect, useRef, useState } from 'react';
import { documentError } from '../lib/documentos';

export function InlineTitle({ title, canWrite, onSave }: { title: string | null; canWrite: boolean; onSave: (title: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false), [value, setValue] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null), button = useRef<HTMLButtonElement>(null), wasEditing = useRef(false);
  useEffect(() => {
    if (editing) { input.current?.focus(); input.current?.select(); }
    else if (wasEditing.current) button.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  // Si el rol cambia mientras se está editando, el formulario deja de estar disponible.
  if (!canWrite) return null;
  return <div className="inline-title">
    {editing ? <form onSubmit={async e => {
      e.preventDefault(); if (busy) return;
      setBusy(true); setError('');
      try { await onSave(value); setEditing(false); }
      catch (err) { setError(documentError(err, 'cambiar el título')); }
      finally { setBusy(false); }
    }} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!busy) { setEditing(false); setError(''); } } }}>
      <label>Título <input ref={input} value={value} disabled={busy} onChange={e => setValue(e.target.value)} /></label>
      <button className="btn" disabled={busy}>Guardar título</button>
      <button type="button" className="btn ghost" disabled={busy} onClick={() => { setEditing(false); setError(''); }}>Cancelar</button>
    </form> : <button ref={button} type="button" className="btn ghost" aria-label={`Cambiar título de ${title || 'Sin título'}`} onClick={() => { setValue(title ?? ''); setEditing(true); }}>Cambiar título</button>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}
