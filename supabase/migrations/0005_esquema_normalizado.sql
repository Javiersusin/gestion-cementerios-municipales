-- ============================================================================
-- Migración 0005 — Esquema normalizado.
--
-- Sustituye la tabla plana `nichos` (una fila por posición, con los datos de
-- la persona y la etiqueta de la unidad repetidos en cada fila) por cuatro
-- entidades separadas:
--
--   zonas      Agrupación de nichos (nombre, color).
--   unidades   Un nicho o columbario (tipo + número + etiqueta + zona).
--              `tipo` distingue las dos subclases de unidad de enterramiento.
--   personas   Datos de cada persona inhumada (nombre, fecha, notas).
--   posiciones Posiciones de una unidad (4 base + centro opcional). Cada
--              posición puede apuntar a una persona; UNIQUE(unidad_id,
--              posicion) y el enum de 5 valores garantizan como máximo 5
--              posiciones por unidad.
--
-- Los datos existentes de `nichos` se migran sin pérdida y después se elimina
-- la tabla antigua. Es seguro aplicarla sobre una base con datos o vacía.
-- Ejecutar en Supabase: SQL Editor o `supabase db push`.
-- ============================================================================

-- ── Enums ───────────────────────────────────────────────────────────────────

do $$
begin
  create type public.tipo_unidad as enum ('columbario', 'nicho');
exception
  when duplicate_object then null;
end $$;

-- ── Tablas ──────────────────────────────────────────────────────────────────

create table if not exists public.personas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (length(btrim(nombre)) > 0),
  fecha      date,
  notas      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.unidades (
  id         uuid primary key default gen_random_uuid(),
  zona_id    uuid references public.zonas (id) on delete cascade,
  numero     integer not null check (numero > 0),
  tipo       public.tipo_unidad not null default 'nicho',
  etiqueta   text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Los columbarios generales pueden no tener zona; un nicho siempre tiene zona.
  constraint unidades_zona_obligatoria_para_nicho check (
    zona_id is not null or tipo = 'columbario'
  ),
  -- No puede haber dos unidades del mismo tipo con el mismo número en la
  -- misma zona (incluidos los columbarios generales sin zona).
  constraint unidades_zona_tipo_numero_unica
    unique nulls not distinct (zona_id, tipo, numero)
);

create table if not exists public.posiciones (
  id         uuid primary key default gen_random_uuid(),
  unidad_id  uuid not null references public.unidades (id) on delete cascade,
  posicion   public.posicion_nicho not null,
  persona_id uuid references public.personas (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Una unidad no puede repetir posición: con los 5 valores del enum, como
  -- máximo tendrá 5 posiciones (4 base + centro opcional).
  constraint posiciones_unidad_posicion_unica unique (unidad_id, posicion),
  -- Una persona solo puede ocupar una posición.
  constraint posiciones_persona_unica unique (persona_id)
);

-- ── Índices ─────────────────────────────────────────────────────────────────

create index if not exists idx_unidades_zona_id on public.unidades (zona_id);
create index if not exists idx_unidades_numero on public.unidades (numero);
create index if not exists idx_unidades_tipo on public.unidades (tipo);
create index if not exists idx_posiciones_unidad_id on public.posiciones (unidad_id);
create index if not exists idx_posiciones_persona_id on public.posiciones (persona_id);
create index if not exists idx_personas_nombre on public.personas (lower(nombre));

-- ── Migración de datos desde la tabla antigua `nichos` ──────────────────────

create temporary table tmp_personas_migracion as
select n.id as nicho_id,
       gen_random_uuid() as persona_id,
       btrim(n.nombre_persona) as nombre,
       n.fecha,
       n.notas,
       n.created_at,
       n.updated_at
  from public.nichos n
 where n.nombre_persona is not null
   and btrim(n.nombre_persona) <> '';

insert into public.unidades (zona_id, tipo, numero, etiqueta, created_at, updated_at)
select n.zona_id,
       n.tipo::text::public.tipo_unidad,
       n.numero,
       coalesce(max(n.etiqueta), ''),
       min(n.created_at),
       max(n.updated_at)
  from public.nichos n
 group by n.zona_id, n.tipo, n.numero;

insert into public.personas (id, nombre, fecha, notas, created_at, updated_at)
select persona_id, nombre, fecha, notas, created_at, updated_at
  from tmp_personas_migracion;

insert into public.posiciones (id, unidad_id, posicion, persona_id, created_at, updated_at)
select n.id,
       u.id,
       n.posicion,
       tp.persona_id,
       n.created_at,
       n.updated_at
  from public.nichos n
  join public.unidades u
    on u.zona_id is not distinct from n.zona_id
   and u.tipo = n.tipo::text::public.tipo_unidad
   and u.numero = n.numero
  left join tmp_personas_migracion tp on tp.nicho_id = n.id;

drop table tmp_personas_migracion;

-- ── Triggers ────────────────────────────────────────────────────────────────

drop trigger if exists trg_personas_updated_at on public.personas;
create trigger trg_personas_updated_at
  before update on public.personas
  for each row execute function public.set_updated_at();

drop trigger if exists trg_unidades_updated_at on public.unidades;
create trigger trg_unidades_updated_at
  before update on public.unidades
  for each row execute function public.set_updated_at();

drop trigger if exists trg_posiciones_updated_at on public.posiciones;
create trigger trg_posiciones_updated_at
  before update on public.posiciones
  for each row execute function public.set_updated_at();

-- Cuando una posición se borra o deja de estar ocupada, elimina la persona si
-- ya no la referencia ninguna posición. Así borrar una unidad o una zona en
-- cascada no deja personas huérfanas.
create or replace function public.limpiar_persona_huerfana()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'DELETE' then
    if old.persona_id is not null then
      delete from public.personas p
       where p.id = old.persona_id
         and not exists (
           select 1 from public.posiciones pos where pos.persona_id = old.persona_id
         );
    end if;
    return old;
  end if;

  if old.persona_id is not null
     and new.persona_id is distinct from old.persona_id then
    delete from public.personas p
     where p.id = old.persona_id
       and not exists (
         select 1 from public.posiciones pos where pos.persona_id = old.persona_id
       );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_posiciones_limpiar_persona on public.posiciones;
create trigger trg_posiciones_limpiar_persona
  after delete or update of persona_id on public.posiciones
  for each row execute function public.limpiar_persona_huerfana();

-- ── RPCs (mismas firmas, ahora sobre el esquema normalizado) ────────────────

-- 1) Ajuste atómico de nichos de una zona -------------------------------

create or replace function public.ajustar_nichos_zona(
  p_zona_id   uuid,
  p_objetivo  integer
)
returns jsonb
language plpgsql
as $$
declare
  v_zona_id    uuid;
  v_actuales   integer;
  v_faltan     integer;
  v_max        integer;
  v_creados    integer := 0;
  v_borrados   integer := 0;
  v_bloqueado  integer := null;
  v_numeros    integer[];
  v_numero     integer;
begin
  if p_zona_id is null then
    raise exception 'Falta la zona' using errcode = '22023';
  end if;
  if p_objetivo is null or p_objetivo < 0 then
    raise exception 'El número de nichos debe ser 0 o más' using errcode = '22023';
  end if;

  select id into v_zona_id
    from public.zonas
   where id = p_zona_id
     for update;

  if v_zona_id is null then
    raise exception 'La zona no existe' using errcode = 'P0002';
  end if;

  select count(*), coalesce(max(numero), 0)
    into v_actuales, v_max
    from public.unidades
   where zona_id = p_zona_id
     and tipo = 'nicho';

  if v_actuales < p_objetivo then
    v_faltan := p_objetivo - v_actuales;

    with ocupados as (
      select numero
        from public.unidades
       where zona_id = p_zona_id
         and tipo = 'nicho'
    ),
    candidatos as (
      select g.n
        from generate_series(1, v_max + v_faltan) as g(n)
       where not exists (select 1 from ocupados o where o.numero = g.n)
       order by g.n
       limit v_faltan
    )
    select array_agg(n order by n) into v_numeros from candidatos;

    if v_numeros is not null and array_length(v_numeros, 1) > 0 then
      with nuevas as (
        insert into public.unidades (zona_id, numero, tipo)
        select p_zona_id, a.n, 'nicho'::public.tipo_unidad
          from unnest(v_numeros) as a(n)
        returning id
      )
      insert into public.posiciones (unidad_id, posicion)
      select n.id, p.posicion::public.posicion_nicho
        from nuevas n
        cross join (values ('abajo_izda'), ('abajo_dcha'), ('arriba_izda'), ('arriba_dcha'))
             as p(posicion);

      v_creados := array_length(v_numeros, 1);
    end if;

  elsif v_actuales > p_objetivo then
    for v_numero in
      select numero
        from public.unidades
       where zona_id = p_zona_id
         and tipo = 'nicho'
       order by numero desc
    loop
      exit when v_borrados >= v_actuales - p_objetivo;

      if exists (
        select 1
          from public.unidades u
          join public.posiciones p on p.unidad_id = u.id
         where u.zona_id = p_zona_id
           and u.tipo = 'nicho'
           and u.numero = v_numero
           and p.persona_id is not null
      ) then
        v_bloqueado := v_numero;
        exit;
      end if;

      delete from public.unidades
       where zona_id = p_zona_id
         and tipo = 'nicho'
         and numero = v_numero;

      v_borrados := v_borrados + 1;
    end loop;
  end if;

  return jsonb_build_object(
    'antes',         v_actuales,
    'despues',       v_actuales + v_creados - v_borrados,
    'creados',       v_creados,
    'borrados',      v_borrados,
    'bloqueado_en',  v_bloqueado
  );
end;
$$;

-- 2) Borrado de posiciones solo si están libres -----------------------------

create or replace function public.eliminar_posiciones_si_libres(p_ids uuid[])
returns jsonb
language plpgsql
as $$
declare
  v_total     integer := 0;
  v_ocupadas  integer := 0;
begin
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then
    return jsonb_build_object('comprobadas', 0, 'borradas', 0);
  end if;

  perform 1
    from public.posiciones
   where id = any (p_ids)
     for update;

  select count(*),
         count(*) filter (where persona_id is not null)
    into v_total, v_ocupadas
    from public.posiciones
   where id = any (p_ids);

  if v_ocupadas > 0 then
    raise exception 'Hay posiciones ocupadas: vacíalas antes de borrarlas'
      using errcode = 'R0001';
  end if;

  delete from public.posiciones
   where id = any (p_ids);

  return jsonb_build_object('comprobadas', v_total, 'borradas', v_total);
end;
$$;

-- 3) Borrado de una unidad completa solo si está libre ---------------------

create or replace function public.eliminar_unidad_si_libre(p_unidad_id uuid)
returns jsonb
language plpgsql
as $$
declare
  v_unidad_id  uuid;
  v_total      integer := 0;
  v_ocupadas   integer := 0;
begin
  if p_unidad_id is null then
    raise exception 'Falta la unidad' using errcode = '22023';
  end if;

  select id into v_unidad_id
    from public.unidades
   where id = p_unidad_id
     for update;

  if v_unidad_id is null then
    return jsonb_build_object('eliminada', false, 'posiciones', 0);
  end if;

  perform 1
    from public.posiciones
   where unidad_id = p_unidad_id
     for update;

  select count(*),
         count(*) filter (where persona_id is not null)
    into v_total, v_ocupadas
    from public.posiciones
   where unidad_id = p_unidad_id;

  if v_ocupadas > 0 then
    raise exception 'Hay posiciones ocupadas: vacíalas antes de borrarla'
      using errcode = 'R0001';
  end if;

  delete from public.unidades
   where id = p_unidad_id;

  return jsonb_build_object('eliminada', true, 'posiciones', v_total);
end;
$$;

-- 4) Creación atómica de unidades con sus 4 posiciones base ----------------

create or replace function public.crear_unidades(
  p_zona_id  uuid,
  p_tipo     public.tipo_unidad,
  p_numeros  integer[]
)
returns jsonb
language plpgsql
as $$
declare
  v_unidades jsonb;
begin
  if p_numeros is null or coalesce(array_length(p_numeros, 1), 0) = 0 then
    return '[]'::jsonb;
  end if;

  if p_tipo is null then
    raise exception 'Falta el tipo de unidad' using errcode = '22023';
  end if;

  if p_tipo = 'nicho' and p_zona_id is null then
    raise exception 'Un nicho necesita una zona' using errcode = '23514';
  end if;

  with nuevas as (
    insert into public.unidades (zona_id, tipo, numero)
    select p_zona_id, p_tipo, n
      from unnest(p_numeros) as n
    returning id, zona_id, numero, tipo, etiqueta
  ),
  posiciones_nuevas as (
    insert into public.posiciones (unidad_id, posicion)
    select nu.id, p.posicion::public.posicion_nicho
      from nuevas nu
      cross join (values ('abajo_izda'), ('abajo_dcha'), ('arriba_izda'), ('arriba_dcha'))
           as p(posicion)
    returning id, unidad_id, posicion, updated_at
  )
  select jsonb_agg(
           jsonb_build_object(
             'id',         nu.id,
             'zona_id',    nu.zona_id,
             'numero',     nu.numero,
             'tipo',       nu.tipo::text,
             'etiqueta',   nu.etiqueta,
             'posiciones', coalesce((
               select jsonb_agg(
                 jsonb_build_object(
                   'id',         po.id,
                   'unidad_id',  po.unidad_id,
                   'posicion',   po.posicion::text,
                   'updated_at', po.updated_at,
                   'personas',   null
                 )
                 order by po.posicion
               )
               from posiciones_nuevas po
               where po.unidad_id = nu.id
             ), '[]'::jsonb)
           )
           order by nu.numero
         )
    into v_unidades
    from nuevas nu;

  return coalesce(v_unidades, '[]'::jsonb);
end;
$$;

-- 5) Guardado con control optimista por updated_at --------------------------

create or replace function public.guardar_posicion(
  p_id                  uuid,
  p_nombre              text,
  p_fecha               date,
  p_notas               text,
  p_esperado_updated_at timestamptz default null
)
returns jsonb
language plpgsql
as $$
declare
  v_pos            public.posiciones%rowtype;
  v_persona_id     uuid;
  v_nombre         text;
  v_notas          text;
  v_actual_nombre  text;
  v_actual_fecha   date;
  v_actual_notas   text;
  v_actualizado    timestamptz;
begin
  if p_id is null then
    raise exception 'Falta la posición' using errcode = '22023';
  end if;

  select * into v_pos
    from public.posiciones
   where id = p_id
     for update;

  if not found then
    return jsonb_build_object('estado', 'no_encontrada');
  end if;

  if v_pos.persona_id is not null then
    select p.nombre, p.fecha, p.notas
      into v_actual_nombre, v_actual_fecha, v_actual_notas
      from public.personas p
     where p.id = v_pos.persona_id;
  end if;

  if p_esperado_updated_at is not null
     and v_pos.updated_at is distinct from p_esperado_updated_at then
    return jsonb_build_object(
      'estado',     'conflicto',
      'nombre',     v_actual_nombre,
      'fecha',      v_actual_fecha,
      'notas',      v_actual_notas,
      'updated_at', v_pos.updated_at
    );
  end if;

  v_nombre := nullif(btrim(coalesce(p_nombre, '')), '');
  v_notas  := nullif(btrim(coalesce(p_notas, '')), '');

  if v_nombre is null then
    update public.posiciones
       set persona_id = null
     where id = p_id
     returning updated_at into v_actualizado;

    return jsonb_build_object(
      'estado',     'ok',
      'nombre',     null,
      'fecha',      null,
      'notas',      null,
      'updated_at', v_actualizado
    );
  end if;

  if v_pos.persona_id is null then
    insert into public.personas (nombre, fecha, notas)
    values (v_nombre, p_fecha, v_notas)
    returning id into v_persona_id;

    update public.posiciones
       set persona_id = v_persona_id
     where id = p_id
     returning updated_at into v_actualizado;
  else
    update public.personas
       set nombre = v_nombre,
           fecha  = p_fecha,
           notas  = v_notas
     where id = v_pos.persona_id;

    update public.posiciones
       set updated_at = now()
     where id = p_id
     returning updated_at into v_actualizado;
  end if;

  return jsonb_build_object(
    'estado',     'ok',
    'nombre',     v_nombre,
    'fecha',      p_fecha,
    'notas',      v_notas,
    'updated_at', v_actualizado
  );
end;
$$;

-- ── Eliminar tabla y enum antiguos ──────────────────────────────────────────

drop table if exists public.nichos;
drop type if exists public.tipo_nicho;

-- ── Row Level Security ──────────────────────────────────────────────────────
-- Ninguna política concede nada a `anon`: solo usuarios autenticados.

alter table public.personas   enable row level security;
alter table public.unidades   enable row level security;
alter table public.posiciones enable row level security;

-- PERSONAS -------------------------------------------------------------------

drop policy if exists "personas_select_autenticados" on public.personas;
create policy "personas_select_autenticados"
  on public.personas for select
  to authenticated
  using (true);

drop policy if exists "personas_insert_autenticados" on public.personas;
create policy "personas_insert_autenticados"
  on public.personas for insert
  to authenticated
  with check (true);

drop policy if exists "personas_update_autenticados" on public.personas;
create policy "personas_update_autenticados"
  on public.personas for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "personas_delete_autenticados" on public.personas;
create policy "personas_delete_autenticados"
  on public.personas for delete
  to authenticated
  using (true);

-- UNIDADES -------------------------------------------------------------------

drop policy if exists "unidades_select_autenticados" on public.unidades;
create policy "unidades_select_autenticados"
  on public.unidades for select
  to authenticated
  using (true);

drop policy if exists "unidades_insert_autenticados" on public.unidades;
create policy "unidades_insert_autenticados"
  on public.unidades for insert
  to authenticated
  with check (true);

drop policy if exists "unidades_update_autenticados" on public.unidades;
create policy "unidades_update_autenticados"
  on public.unidades for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "unidades_delete_autenticados" on public.unidades;
create policy "unidades_delete_autenticados"
  on public.unidades for delete
  to authenticated
  using (true);

-- POSICIONES -----------------------------------------------------------------

drop policy if exists "posiciones_select_autenticados" on public.posiciones;
create policy "posiciones_select_autenticados"
  on public.posiciones for select
  to authenticated
  using (true);

drop policy if exists "posiciones_insert_autenticados" on public.posiciones;
create policy "posiciones_insert_autenticados"
  on public.posiciones for insert
  to authenticated
  with check (true);

drop policy if exists "posiciones_update_autenticados" on public.posiciones;
create policy "posiciones_update_autenticados"
  on public.posiciones for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "posiciones_delete_autenticados" on public.posiciones;
create policy "posiciones_delete_autenticados"
  on public.posiciones for delete
  to authenticated
  using (true);

-- ── Permisos ────────────────────────────────────────────────────────────────

revoke all on table public.personas   from anon;
revoke all on table public.unidades   from anon;
revoke all on table public.posiciones from anon;
revoke all on table public.zonas      from anon;

grant select, insert, update, delete on table public.personas   to authenticated;
grant select, insert, update, delete on table public.unidades   to authenticated;
grant select, insert, update, delete on table public.posiciones to authenticated;
grant select, insert, update, delete on table public.zonas      to authenticated;

revoke execute on function public.ajustar_nichos_zona(uuid, integer) from public, anon;
revoke execute on function public.eliminar_posiciones_si_libres(uuid[]) from public, anon;
revoke execute on function public.eliminar_unidad_si_libre(uuid) from public, anon;
revoke execute on function public.crear_unidades(uuid, public.tipo_unidad, integer[]) from public, anon;
revoke execute on function public.guardar_posicion(uuid, text, date, text, timestamptz) from public, anon;

grant execute on function public.ajustar_nichos_zona(uuid, integer) to authenticated;
grant execute on function public.eliminar_posiciones_si_libres(uuid[]) to authenticated;
grant execute on function public.eliminar_unidad_si_libre(uuid) to authenticated;
grant execute on function public.crear_unidades(uuid, public.tipo_unidad, integer[]) to authenticated;
grant execute on function public.guardar_posicion(uuid, text, date, text, timestamptz) to authenticated;
