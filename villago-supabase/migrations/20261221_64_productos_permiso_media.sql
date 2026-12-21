-- Aplicada como "productos_permiso_media": los negocios no podían crear ni editar productos
-- (permission denied for table products) porque faltaba el permiso en la columna media.
grant insert (media), update (media) on public.products to authenticated;
