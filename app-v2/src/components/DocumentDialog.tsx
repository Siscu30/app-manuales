import { useEffect, useId, useRef, useState } from 'react';

export function DocumentDialog({ title, reject = false, onClose, onConfirm }: { title: string; reject?: boolean; onClose: () => void; onConfirm: (comment: string) => Promise<void> }) {
  const ref = useRef<HTMLDialogElement>(null), heading = useId(), description = useId();
  // React puede enfocar autoFocus durante el commit, antes del efecto.
  const returnFocus = useRef(document.activeElement);
  const fallbackFocus = useRef(returnFocus.current instanceof HTMLElement ? returnFocus.current.closest('main')?.querySelector('h1') : null);
  const [comment, setComment] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    const dialog = ref.current!, previous = returnFocus.current, fallback = fallbackFocus.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
      else if (fallback?.isConnected) fallback.focus();
    };
  }, []);
  return <dialog ref={ref} className="document-dialog" aria-labelledby={heading} aria-describedby={description} onCancel={e => { e.preventDefault(); onClose(); }}>
    <form aria-busy={busy} onSubmit={async e => {
      e.preventDefault(); if (busy) return;
      setBusy(true); setError('');
      try { await onConfirm(comment); onClose(); }
      catch (err) { setError(err instanceof Error ? err.message : 'No se pudo completar la acción.'); }
      finally { setBusy(false); }
    }}>
      <h2 id={heading}>{reject ? 'Rechazar manual' : 'Eliminar definitivamente'}</h2>
      <p id={description}>{reject ? 'Rechazar' : 'Eliminar definitivamente'} «{title}». {reject ? 'El autor podrá ver el motivo del rechazo.' : 'Esta acción no se puede deshacer.'}</p>
      {reject && <label>Motivo del rechazo (opcional)<textarea value={comment} disabled={busy} onChange={e => setComment(e.target.value)} autoFocus /></label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="btn ghost" onClick={onClose} autoFocus={!reject}>Cancelar</button>
        <button type="submit" className="btn" disabled={busy}>{reject ? 'Rechazar' : 'Eliminar definitivamente'}</button>
      </div>
    </form>
  </dialog>;
}
