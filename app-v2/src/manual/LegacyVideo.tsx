import { useContext, useEffect, useState } from 'react';
import { LegacyMediaContext } from './legacyMedia';

/** Resolves private video paths for display only. Never persists a signed URL or changes the block. */
export function LegacyVideo({ path }: { path: string }) {
  const storage = useContext(LegacyMediaContext)?.storage;
  const [resolved, setResolved] = useState({ path: '', url: '' });
  const [failedUrl, setFailedUrl] = useState('');
  useEffect(() => {
    let active = true;
    if (path && storage) void storage.signedUrl(path).then(
      url => { if (active) setResolved({ path, url }); },
      () => { if (active) setResolved({ path, url: '' }); },
    );
    return () => { active = false; };
  }, [path, storage]);
  const url = resolved.path === path && resolved.url !== failedUrl ? resolved.url : '';
  return <figure className="bk-legacy-video">
    <figcaption>Vídeo subido</figcaption>
    {url
      ? <video src={url} controls preload="metadata" aria-label="Vídeo subido" onError={() => setFailedUrl(url)} />
      : <p role="status">Vídeo no disponible</p>}
  </figure>;
}
