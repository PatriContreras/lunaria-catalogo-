-- Permite al administrador autorizado consultar también contenido oculto/no publicado.
-- Ejecutar después del schema.sql inicial.

drop policy if exists "Admins can read all collections" on public.collections;
create policy "Admins can read all collections" on public.collections
  for select to authenticated using (public.is_lunaria_admin());

drop policy if exists "Admins can read all products" on public.products;
create policy "Admins can read all products" on public.products
  for select to authenticated using (public.is_lunaria_admin());

drop policy if exists "Admins can read brand settings" on public.brand_settings;
create policy "Admins can read brand settings" on public.brand_settings
  for select to authenticated using (public.is_lunaria_admin());
