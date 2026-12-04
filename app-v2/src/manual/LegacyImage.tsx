import { useContext, useEffect, useRef, useState } from 'react';
import type { LegacyBlock } from './convert';
import { IMAGE_ACCEPT } from './imageStorage';
import { LegacyMediaContext } from './legacyMedia';

interface Props {
  original: LegacyBlock; blockId: string; editable: boolean;
  onChange: (changes: Record<string, unknown>) => void;
}

export function LegacyImage({ original, blockId, editable, onChange }: Props) {
  const media = useContext(LegacyMediaContext);
  const [resolved, setResolved] = useState({ path: '', url: '' });
  const [failedUrl, setFailedUrl] = useState('');
  const [status, setStatus] = useState('');
  const [uploading, setUploading] = useState(false);
  const current = useRef({ editable, media, onChange });
  current.current = { editable, media, onChange };
  const mounted = useRef(false);
  const path = typeof original.storagePath === 'string' ? original.storagePath : '';
  const storage = media?.storage;
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    let active = true;
    if (path && storage) void storage.signedUrl(path).then(url => { if (active) setResolved({ path, url }); });
    return () => { active = false; };
  }, [path, storage]);

  async function upload(file: File) {
    if (!editable || !media?.canWrite || uploading) return;
    setUploading(true); setStatus('Subiendo imagen…');
    try {
      const storagePath = await media.storage.upload(file, {
        userId: media.userId, manualId: media.manualId, blockId: original.id || blockId,
      }, editable && media.canWrite);
      if (!mounted.current) return;
      if (current.current.editable && current.current.media?.canWrite) {
        // Clear old sources: legacy rendering/export can prioritize them over storagePath.
        const oldSources = Object.fromEntries(['src', '_externalSrc'].filter(key => Object.prototype.hasOwnProperty.call(original, key)).map(key => [key, '']));
        current.current.onChange({ storagePath, ...oldSources });
        setStatus('Imagen subida.');
      } else setStatus('La imagen no se aplicó: el manual está en modo de solo lectura.');
    } catch (error) {
      if (mounted.current) setStatus(error instanceof Error ? error.message : 'No se pudo subir la imagen.');
    } finally { if (mounted.current) setUploading(false); }
  }

  const url = resolved.path === path && resolved.url !== failedUrl ? resolved.url : '';
  const width = typeof original.width === 'string' && /^(?:[1-9]\d?|100)%$/.test(original.width) ? original.width : '100%';
  return <>
    {url
      ? <img className="bk-legacy-image" src={url} alt={typeof original.alt === 'string' && original.alt || typeof original.caption === 'string' && original.caption || 'Imagen del manual'} style={{ width }} onError={() => setFailedUrl(url)} />
      : <p className="muted" role="img" aria-label="Imagen no disponible">Imagen no disponible</p>}
    <label>Reemplazar imagen (máximo 16 MB)
      <input type="file" accept={IMAGE_ACCEPT} disabled={!editable || !media?.canWrite || uploading} onChange={event => {
        const file = event.target.files?.[0]; event.target.value = '';
        if (file) void upload(file);
      }} />
    </label>
    <p role="status" aria-live="polite">{status}</p>
  </>;
}
