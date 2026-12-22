-- ============================================================================
-- Migración 0006 — Zona obligatoria, zona NOZONA y nombre de zona único.
--
-- Objetivos:
--   1. Garantizar que el nombre de una zona identifica de forma única a la zona.
--   2. Crear la zona especial `NOZONA` y reasignar a ella las unidades que
--      antes no tenían zona (columbarios generales).
--   3. Hacer `unidades.zona_id` NOT NULL, de modo que toda unidad pertenezca
--      a una zona y la clave natural `(zona, tipo, numero)` nunca contenga NULL.
--   4. Adaptar `crear_unidades` para que siga aceptando `p_zona_id = NULL` en
--      columbarios generales, resolviéndolo internamente a la zona `NOZONA`.
-- ============================================================================

-- ── 1) Nombre de zona único ─────────────────────────────────────────────────

alter table public.zonas
  drop constraint if exists zonas_nombre_unica;

alter table public.zonas
  add constraint zonas_nombre_unica unique (nombre);

-- ── 2) Zona NOZONA para unidades sin zona ───────────────────────────────────

insert into public.zonas (nombre, color)
values ('NOZONA', 'blue')
on conflict (nombre) do nothing;

-- ── 3) Reasignar las unidades que no tenían zona ────────────────────────────

update public.unidades
   set zona_id = (select id from public.zonas where nombre = 'NOZONA')
 where zona_id is null;

-- ── 4) Zona obligatoria para todas las unidades ─────────────────────────────

alter table public.unidades
  drop constraint if exists unidades_zona_obligatoria_para_nicho;

alter table public.unidades
  alter column zona_id set not null;

-- Al no poder ser NULL `zona_id`, la restricción de unicidad ya no necesita
-- `NULLS NOT DISTINCT`.
alter table public.unidades
  drop constraint if exists unidades_zona_tipo_numero_unica;

alter table public.unidades
  add constraint unidades_zona_tipo_numero_unica unique (zona_id, tipo, numero);

-- ── 5) Creación atómica de unidades: NULL en zona -> NOZONA ─────────────────

create or replace function public.crear_unidades(
  p_zona_id  uuid,
  p_tipo     public.tipo_unidad,
  p_numeros  integer[]
)
returns jsonb
language plpgsql
as $$
declare
  v_zona_id  uuid := p_zona_id;
  v_unidades jsonb;
begin
  if p_numeros is null or coalesce(array_length(p_numeros, 1), 0) = 0 then
    return '[]'::jsonb;
  end if;

  if p_tipo is null then
    raise exception 'Falta el tipo de unidad' using errcode = '22023';
  end if;

  if p_zona_id is null then
    if p_tipo = 'nicho' then
      raise exception 'Un nicho necesita una zona' using errcode = '23514';
    end if;

    select id into v_zona_id
      from public.zonas
     where nombre = 'NOZONA';

    if v_zona_id is null then
      raise exception 'No existe la zona NOZONA' using errcode = 'P0002';
    end if;
  end if;

  with nuevas as (
    insert into public.unidades (zona_id, tipo, numero)
    select v_zona_id, p_tipo, n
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

revoke execute on function public.crear_unidades(uuid, public.tipo_unidad, integer[]) from public, anon;
grant execute on function public.crear_unidades(uuid, public.tipo_unidad, integer[]) to authenticated;
