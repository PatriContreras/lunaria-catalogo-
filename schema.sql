-- Esquema inicial para conectar Lunaria a Supabase antes de publicar.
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

alter table public.collections enable row level security;
alter table public.products enable row level security;
alter table public.brand_settings enable row level security;

-- Lectura pública solo de contenido publicado/visible.
create policy "Public can read visible collections" on public.collections
  for select using (is_visible = true);
create policy "Public can read published products" on public.products
  for select using (published = true);
create policy "Public can read brand settings" on public.brand_settings
  for select using (true);

-- Las escrituras requieren un usuario autenticado. Configura el usuario administrador
-- desde Supabase Auth y restringe su acceso antes de publicar.
create policy "Authenticated admins manage collections" on public.collections
  for all to authenticated using (true) with check (true);
create policy "Authenticated admins manage products" on public.products
  for all to authenticated using (true) with check (true);
create policy "Authenticated admins manage brand settings" on public.brand_settings
  for all to authenticated using (true) with check (true);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lunaria-products', 'lunaria-products', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "Public can view product images" on storage.objects
  for select using (bucket_id = 'lunaria-products');
create policy "Authenticated admins upload product images" on storage.objects
  for insert to authenticated with check (bucket_id = 'lunaria-products');
create policy "Authenticated admins update product images" on storage.objects
  for update to authenticated using (bucket_id = 'lunaria-products') with check (bucket_id = 'lunaria-products');
create policy "Authenticated admins delete product images" on storage.objects
  for delete to authenticated using (bucket_id = 'lunaria-products');
