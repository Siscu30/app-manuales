// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';
import { createImageStorage, MAX_IMAGE_BYTES } from './imageStorage';

function fake() {
  const upload = vi.fn(async () => ({ error: null as unknown }));
  const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: 'https://storage.example/signed?token=short-lived' }, error: null as unknown }));
  const from = vi.fn(() => ({ upload, createSignedUrl }));
  return { upload, createSignedUrl, from, storage: createImageStorage({ storage: { from } }, () => 123456789) };
}
const scope = { userId: 'user-id', manualId: 'manual-id', blockId: 'legacy-id' };

test.each([['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/gif', 'gif'], ['image/webp', 'webp'], ['image/avif', 'avif']])('uploads %s using the legacy path and original content type', async (type, ext) => {
  const f = fake(), file = new File(['image'], `test.${ext}`, { type });
  const path = await f.storage.upload(file, scope, true);
  expect(path).toBe(`user-id/manual-id/legacy-id/123456789.${ext}`);
  expect(f.from).toHaveBeenCalledWith('manual-images');
  expect(f.upload).toHaveBeenCalledWith(path, file, { contentType: type, upsert: true });
});

test.each([['image/svg+xml', 'test.svg'], ['image/png', 'test.SVG'], ['image/png', 'test.svgz'], ['text/html', 'image.png'], ['', 'image.jpg'], ['constructor', 'x'], ['__proto__', 'x']])('rejects unsafe image %s / %s before I/O', async (type, name) => {
  const f = fake();
  await expect(f.storage.upload(new File(['bad'], name, { type }), scope, true)).rejects.toThrow('No se admite SVG');
  expect(f.from).not.toHaveBeenCalled();
});

test('rejects oversized files and read-only callers before I/O', async () => {
  const f = fake(), file = new File(['image'], 'x.png', { type: 'image/png' });
  Object.defineProperty(file, 'size', { value: MAX_IMAGE_BYTES + 1 });
  await expect(f.storage.upload(file, scope, true)).rejects.toThrow('16 MB');
  await expect(f.storage.upload(file, scope, false)).rejects.toThrow('permiso');
  expect(f.from).not.toHaveBeenCalled();
});

test.each(['', '../bad', 'other/manual', 'a\\b'])('rejects invalid scope segment %s', async userId => {
  const f = fake();
  await expect(f.storage.upload(new File(['x'], 'x.png', { type: 'image/png' }), { ...scope, userId }, true)).rejects.toThrow('Guarda el manual');
  expect(f.from).not.toHaveBeenCalled();
});

test('propagates upload failure without returning a path', async () => {
  const f = fake(); f.upload.mockResolvedValue({ error: new Error('offline') });
  await expect(f.storage.upload(new File(['x'], 'x.png', { type: 'image/png' }), scope, true)).rejects.toThrow('No se pudo subir');
});

test('uses expiring signed URLs; failed and unsafe URLs become placeholders', async () => {
  const f = fake();
  expect(await f.storage.signedUrl('private/x.png')).toBe('https://storage.example/signed?token=short-lived');
  expect(f.createSignedUrl).toHaveBeenCalledWith('private/x.png', 3600);
  f.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'javascript:alert(1)' }, error: null });
  expect(await f.storage.signedUrl('bad')).toBe('');
  f.createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://storage.example/x.png' }, error: new Error('no access') });
  expect(await f.storage.signedUrl('forbidden')).toBe('');
  f.createSignedUrl.mockRejectedValue(new Error('offline'));
  expect(await f.storage.signedUrl('offline')).toBe('');
});
