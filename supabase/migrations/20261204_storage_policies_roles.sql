-- Aplicada el 2026-12-04 desde el SQL Editor.
-- Solo admin y editor pueden subir o borrar imágenes de manuales; leer sigue igual (cualquier usuario autenticado).
begin;
drop policy "auth upload images" on storage.objects;
create policy "auth upload images" on storage.objects for insert to authenticated
  with check (bucket_id = 'manual-images' and public.get_my_role() in ('admin','editor'));
drop policy "auth delete images" on storage.objects;
create policy "auth delete images" on storage.objects for delete to authenticated
  using (bucket_id = 'manual-images' and public.get_my_role() in ('admin','editor'));
commit;
