-- ============================================================================
-- Migración inicial — Gestión de Columbarios y Nichos (Ayuntamiento)
-- Tablas: zonas, nichos
-- Seguridad: RLS activado en TODAS las tablas. Solo acceden usuarios que el
-- ayuntamiento haya dado de alta manualmente en Supabase Auth (no hay
-- registro público). Todo usuario autenticado tiene permisos completos.
-- Ejecutar en Supabase: SQL Editor o `supabase db push`.
-- ============================================================================

create extension if not exists pgcrypto;

-- ── Enums ───────────────────────────────────────────────────────────────────

do $$
begin
  create type public.tipo_nicho as enum ('columbario', 'nicho');
exception
  when duplicate_object then null;
end $$;

do $$
begin
  create type public.posicion_nicho as enum (
    'abajo_izda', 'abajo_dcha', 'arriba_izda', 'arriba_dcha'
  );
exception
  when duplicate_object then null;
end $$;

-- ── Tablas ──────────────────────────────────────────────────────────────────

create table if not exists public.zonas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(btrim(nombre)) > 0),
  color      text not null default 'blue',
  created_at timestamptz not null default now()
);

create table if not exists public.nichos (
  id             uuid primary key default gen_random_uuid(),
  zona_id        uuid references public.zonas (id) on delete cascade,
  numero         integer not null check (numero > 0),
  tipo           public.tipo_nicho not null default 'nicho',
  posicion       public.posicion_nicho not null,
  nombre_persona text,
  fecha          date,
  notas          text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  -- Los columbarios generales pueden no tener zona; un nicho siempre tiene zona.
  constraint nichos_zona_obligatoria_para_nicho check (
    zona_id is not null or tipo = 'columbario'
  ),
  -- Integridad: cada combinación (numero, posicion) es única dentro de su unidad
  constraint nichos_posicion_unica unique nulls not distinct (zona_id, tipo, numero, posicion)
);

-- ── Índices (búsqueda / filtrado rápido) ────────────────────────────────────

create index if not exists idx_nichos_zona_id on public.nichos (zona_id);
create index if not exists idx_nichos_numero on public.nichos (numero);
create index if not exists idx_nichos_tipo on public.nichos (tipo);
create index if not exists idx_nichos_nombre_persona on public.nichos (lower(nombre_persona));

-- ── Trigger updated_at ──────────────────────────────────────────────────────

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_nichos_updated_at on public.nichos;
create trigger trg_nichos_updated_at
  before update on public.nichos
  for each row execute function public.set_updated_at();

-- ── Row Level Security ──────────────────────────────────────────────────────
-- Ninguna política concede nada a `anon`: solo usuarios autenticados.
-- Todos los usuarios autenticados fueron dados de alta por el ayuntamiento
-- y tienen permisos completos de lectura y escritura.

alter table public.zonas  enable row level security;
alter table public.nichos enable row level security;

-- ZONAS ----------------------------------------------------------------------

drop policy if exists "zonas_select_autenticados" on public.zonas;
create policy "zonas_select_autenticados"
  on public.zonas for select
  to authenticated
  using (true);

drop policy if exists "zonas_insert_autenticados" on public.zonas;
create policy "zonas_insert_autenticados"
  on public.zonas for insert
  to authenticated
  with check (true);

drop policy if exists "zonas_update_autenticados" on public.zonas;
create policy "zonas_update_autenticados"
  on public.zonas for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "zonas_delete_autenticados" on public.zonas;
create policy "zonas_delete_autenticados"
  on public.zonas for delete
  to authenticated
  using (true);

-- NICHOS ---------------------------------------------------------------------

drop policy if exists "nichos_select_autenticados" on public.nichos;
create policy "nichos_select_autenticados"
  on public.nichos for select
  to authenticated
  using (true);

drop policy if exists "nichos_insert_autenticados" on public.nichos;
create policy "nichos_insert_autenticados"
  on public.nichos for insert
  to authenticated
  with check (true);

drop policy if exists "nichos_update_autenticados" on public.nichos;
create policy "nichos_update_autenticados"
  on public.nichos for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "nichos_delete_autenticados" on public.nichos;
create policy "nichos_delete_autenticados"
  on public.nichos for delete
  to authenticated
  using (true);
