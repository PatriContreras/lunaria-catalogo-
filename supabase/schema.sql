-- Lunaria: esquema inicial con acceso público de lectura y escritura restringida
-- exclusivamente al usuario incluido en public.admin_users.

create extension if not exists pgcrypto;

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  cover_image text,
  display_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(10,2) not null default 0 check (price >= 0),
  collection_id uuid references public.collections(id) on delete set null,
  materials text,
  status text not null default 'available' check (status in ('available','reserved','sold')),
  images jsonb not null default '[]'::jsonb,
  featured boolean not null default false,
  published boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.brand_settings (
  id integer primary key default 1 check (id = 1),
  intro text,
  slogan text,
  instagram_url text,
  contact_email text,
  updated_at timestamptz not null default now()
);

-- Lista de usuarios autorizados a administrar Lunaria.
-- No existe ninguna política que permita registrarse como administrador desde el cliente.
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.collections enable row level security;
alter table public.products enable row level security;
alter table public.brand_settings enable row level security;
alter table public.admin_users enable row level security;

-- Función segura para comprobar si el usuario autenticado está autorizado.
create or replace function public.is_lunaria_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_lunaria_admin() from public;
grant execute on function public.is_lunaria_admin() to authenticated;

-- Permisos SQL; las políticas RLS determinan qué filas puede consultar o modificar cada rol.
grant select on public.collections, public.products, public.brand_settings to anon, authenticated;
grant insert, update, delete on public.collections, public.products, public.brand_settings to authenticated;
grant select on public.admin_users to authenticated;

-- Lectura pública del catálogo publicado/visible.
drop policy if exists "Public can read visible collections" on public.collections;
create policy "Public can read visible collections" on public.collections
  for select to anon, authenticated using (is_visible = true);

drop policy if exists "Public can read published products" on public.products;
create policy "Public can read published products" on public.products
  for select to anon, authenticated using (published = true);

drop policy if exists "Public can read brand settings" on public.brand_settings;
create policy "Public can read brand settings" on public.brand_settings
  for select to anon, authenticated using (true);

-- El administrador solo puede consultar su propia autorización.
drop policy if exists "Admins can read own admin record" on public.admin_users;
create policy "Admins can read own admin record" on public.admin_users
  for select to authenticated using (user_id = (select auth.uid()));

-- Solo los usuarios incluidos manualmente en admin_users pueden gestionar el catálogo.
drop policy if exists "Authenticated admins manage collections" on public.collections;
create policy "Authenticated admins manage collections" on public.collections
  for all to authenticated
  using (public.is_lunaria_admin())
  with check (public.is_lunaria_admin());

drop policy if exists "Authenticated admins manage products" on public.products;
create policy "Authenticated admins manage products" on public.products
  for all to authenticated
  using (public.is_lunaria_admin())
  with check (public.is_lunaria_admin());

drop policy if exists "Authenticated admins manage brand settings" on public.brand_settings;
create policy "Authenticated admins manage brand settings" on public.brand_settings
  for all to authenticated
  using (public.is_lunaria_admin())
  with check (public.is_lunaria_admin());

-- Almacenamiento público para mostrar imágenes del catálogo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lunaria-products', 'lunaria-products', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
set public = true,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Public can view product images" on storage.objects;
create policy "Public can view product images" on storage.objects
  for select to anon, authenticated using (bucket_id = 'lunaria-products');

drop policy if exists "Authenticated admins upload product images" on storage.objects;
create policy "Authenticated admins upload product images" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lunaria-products' and public.is_lunaria_admin());

drop policy if exists "Authenticated admins update product images" on storage.objects;
create policy "Authenticated admins update product images" on storage.objects
  for update to authenticated
  using (bucket_id = 'lunaria-products' and public.is_lunaria_admin())
  with check (bucket_id = 'lunaria-products' and public.is_lunaria_admin());

drop policy if exists "Authenticated admins delete product images" on storage.objects;
create policy "Authenticated admins delete product images" on storage.objects
  for delete to authenticated
  using (bucket_id = 'lunaria-products' and public.is_lunaria_admin());
