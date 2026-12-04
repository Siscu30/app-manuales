import { safeUrl } from '../tablas/safety';

// Same ceiling as the image export pipeline, which must be able to embed every upload.
export const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/avif': 'avif',
};
export const IMAGE_ACCEPT = Object.keys(EXTENSIONS).join(',');

export interface ImageStorageClient {
  storage: { from: (bucket: string) => {
    upload: (path: string, file: File, options: { contentType: string; upsert: boolean }) => PromiseLike<{ error: unknown }>;
    createSignedUrl: (path: string, expiresIn: number) => PromiseLike<{ data: { signedUrl: string } | null; error: unknown }>;
  } };
}
export interface ImageScope { userId: string; manualId: string; blockId: string }

export function createImageStorage(client: ImageStorageClient, now = Date.now) {
  return {
    async upload(file: File, scope: ImageScope, canWrite: boolean): Promise<string> {
      if (!canWrite) throw new Error('No tienes permiso para subir imágenes.');
      const extension = Object.prototype.hasOwnProperty.call(EXTENSIONS, file.type) ? EXTENSIONS[file.type] : undefined;
      if (!extension || /\.svgz?$/i.test(file.name)) throw new Error('Usa una imagen PNG, JPEG, GIF, WebP o AVIF. No se admite SVG.');
      if (file.size > MAX_IMAGE_BYTES) throw new Error('La imagen supera el máximo de 16 MB.');
      if (Object.values(scope).some(part => !/^[\w-]+$/.test(part))) throw new Error('Guarda el manual antes de subir una imagen.');
      const path = `${scope.userId}/${scope.manualId}/${scope.blockId}/${now()}.${extension}`;
      const { error } = await client.storage.from('manual-images').upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw new Error('No se pudo subir la imagen. Vuelve a intentarlo.');
      return path;
    },
    async signedUrl(path: string): Promise<string> {
      try {
        const { data, error } = await client.storage.from('manual-images').createSignedUrl(path, 3600);
        const url = error ? '' : safeUrl(data?.signedUrl);
        return /^https?:\/\//i.test(url) ? url : '';
      } catch { return ''; }
    },
  };
}
export type ImageStorage = ReturnType<typeof createImageStorage>;
