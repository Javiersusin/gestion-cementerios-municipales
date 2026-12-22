-- ============================================================================
-- Migración 0004 — Atomicidad y concurrencia (RPCs).
--
--  1) ajustar_nichos_zona           Crea/borra nichos de una zona en UNA
--                                   transacción. Antes el frontend hacía un
--                                   bucle de INSERT/DELETE sueltos: si fallaba
--                                   a mitad, la zona quedaba a medias.
--  2) eliminar_posiciones_si_libres Borra posiciones SOLO si están libres, con
--                                   la comprobación dentro de la MISMA
--                                   transacción que el borrado (antes se
--                                   comprobaba sobre el estado local del
--                                   navegador, que puede estar desactualizado).
--  3) guardar_posicion              Guardado con control optimista por
--                                   `updated_at`: si otro usuario guardó
--                                   después, devuelve 'conflicto' con los
--                                   valores actuales y NO sobrescribe.
--
-- Las tres son SECURITY INVOKER (el valor por defecto): siguen aplicando las
-- políticas RLS de `zonas` y `nichos` (0001_init.sql:87-142) y se ejecutan en
-- la transacción de la petición PostgREST, es decir, todo o nada.
--
-- Borrado en cascada: borrar una `zona` sigue borrando sus nichos vía
-- `on delete cascade` (0001_init.sql:41) SIN pasar por estas funciones, así que
-- una zona con posiciones ocupadas sí se puede eliminar.
--
-- Ejecutar en Supabase: SQL Editor o `supabase db push`.
-- ============================================================================

-- ── 1) Ajuste atómico de nichos de una zona ─────────────────────────────────
--
-- p_objetivo = número final de nichos que debe tener la zona.
-- Devuelve: antes, despues, creados, borrados y, si no se pudo reducir hasta
-- el objetivo porque hay un nicho ocupado, `bloqueado_en` (su número).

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
  v_ocupadas   integer;
  v_numero     integer;
begin
  if p_zona_id is null then
    raise exception 'Falta la zona' using errcode = '22023';
  end if;
  if p_objetivo is null or p_objetivo < 0 then
    raise exception 'El número de nichos debe ser 0 o más' using errcode = '22023';
  end if;

  -- Lock sobre la fila de la zona: dos ajustes simultáneos sobre la MISMA
  -- zona se serializan (el segundo espera a que el primero confirme), así que
  -- ninguno de los dos parte de un recuento viejo.
  select id into v_zona_id
    from public.zonas
   where id = p_zona_id
     for update;

  if v_zona_id is null then
    raise exception 'La zona no existe' using errcode = 'P0002';
  end if;

  select count(distinct numero), coalesce(max(numero), 0)
    into v_actuales, v_max
    from public.nichos
   where zona_id = p_zona_id
     and tipo = 'nicho';

  if v_actuales < p_objetivo then
    -- ── Crear: numeración desde 1, rellenando huecos (igual que la app) ──
    v_faltan := p_objetivo - v_actuales;

    with ocupados as (
      select distinct numero
        from public.nichos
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
      insert into public.nichos (zona_id, numero, tipo, posicion)
      select p_zona_id, a.n, 'nicho'::public.tipo_nicho, p.posicion::public.posicion_nicho
        from unnest(v_numeros) as a(n)
        cross join (values ('abajo_izda'), ('abajo_dcha'), ('arriba_izda'), ('arriba_dcha'))
             as p(posicion);

      v_creados := array_length(v_numeros, 1);
    end if;

  elsif v_actuales > p_objetivo then
    -- ── Borrar: desde el número más alto, solo unidades totalmente libres ──
    -- Si la que toca está ocupada se PARA (igual que el flujo anterior): no se
    -- dejan huecos por el medio y el caller recibe `bloqueado_en` para avisar.
    for v_numero in
      select numero
        from public.nichos
       where zona_id = p_zona_id
         and tipo = 'nicho'
       group by numero
       order by numero desc
    loop
      exit when v_borrados >= v_actuales - p_objetivo;

      select count(*)
        into v_ocupadas
        from public.nichos
       where zona_id = p_zona_id
         and tipo = 'nicho'
         and numero = v_numero
         and coalesce(btrim(nombre_persona), '') <> '';

      if v_ocupadas > 0 then
        v_bloqueado := v_numero;
        exit;
      end if;

      delete from public.nichos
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

-- ── 2) Borrado de posiciones solo si están libres ───────────────────────────
--
-- Bloquea primero las filas (FOR UPDATE) para que nadie pueda ocuparlas entre
-- la comprobación y el DELETE: la comprobación y el borrado comparten
-- transacción, o se borra todo o no se borra nada.
--
-- Si alguna posición está ocupada lanza R0001 y NO se borra NADA.
-- Una posición "ocupada" es la que tiene persona asignada (nombre no vacío),
-- que es como la define la app (`!!slot.name`).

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

  -- Bloqueo de filas: una transacción concurrente que quiera ocupar una de
  -- estas posiciones quedará esperando a que esta confirme (y si esa posición
  -- desaparece, su guardado devolverá 'no_encontrada').
  perform 1
    from public.nichos
   where id = any (p_ids)
     for update;

  select count(*),
         count(*) filter (where coalesce(btrim(nombre_persona), '') <> '')
    into v_total, v_ocupadas
    from public.nichos
   where id = any (p_ids);

  if v_ocupadas > 0 then
    raise exception 'Hay posiciones ocupadas: vacíalas antes de borrarlas'
      using errcode = 'R0001';
  end if;

  delete from public.nichos
   where id = any (p_ids);

  return jsonb_build_object('comprobadas', v_total, 'borradas', v_total);
end;
$$;

-- ── 3) Guardado con control optimista por updated_at ────────────────────────
--
-- p_esperado_updated_at es el `updated_at` que el frontend LEYÓ al abrir la
-- ficha. Si ha cambiado, es que otro usuario guardó después: se devuelve
-- 'conflicto' junto con los valores ACTUALES y no se escribe nada, para que la
-- interfaz los muestre y el usuario decida de nuevo.
--
-- Se pasa siempre como cadena (se recibe de PostgREST y se devuelve tal cual),
-- de modo que se conservan los microsegundos: convertirla a Date en JavaScript
-- perdería precisión y produciría falsos conflictos.
--
-- Si p_esperado_updated_at es NULL se omite la comprobación (compatibilidad).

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
  v_fila       public.nichos%rowtype;
  v_nombre     text;
  v_fecha      date;
  v_notas      text;
  v_actualizado timestamptz;
begin
  if p_id is null then
    raise exception 'Falta la posición' using errcode = '22023';
  end if;

  -- FOR UPDATE: nadie puede escribir la fila entre la comprobación y el
  -- UPDATE, así que o gana este guardado o gana el del otro (y aquí se ve).
  select * into v_fila
    from public.nichos
   where id = p_id
     for update;

  if not found then
    return jsonb_build_object('estado', 'no_encontrada');
  end if;

  if p_esperado_updated_at is not null
     and v_fila.updated_at is distinct from p_esperado_updated_at then
    return jsonb_build_object(
      'estado',         'conflicto',
      'nombre_persona', v_fila.nombre_persona,
      'fecha',          v_fila.fecha,
      'notas',          v_fila.notas,
      'updated_at',     v_fila.updated_at
    );
  end if;

  -- Mismo relleno que hacía el frontend: en blanco -> NULL, y se recorta.
  update public.nichos
     set nombre_persona = nullif(btrim(coalesce(p_nombre, '')), ''),
         fecha          = p_fecha,
         notas          = nullif(btrim(coalesce(p_notas, '')), '')
   where id = p_id
   returning nombre_persona, fecha, notas, updated_at
        into v_nombre, v_fecha, v_notas, v_actualizado;

  return jsonb_build_object(
    'estado',         'ok',
    'nombre_persona', v_nombre,
    'fecha',          v_fecha,
    'notas',          v_notas,
    'updated_at',     v_actualizado
  );
end;
$$;

-- ── Permisos ────────────────────────────────────────────────────────────────
-- Como en 0003_etiqueta_hardening.sql: nada para `anon` ni para `public`;
-- EXECUTE solo para `authenticated` (que es el rol con el que habla la app).

revoke execute on function public.ajustar_nichos_zona(uuid, integer)          from public, anon;
revoke execute on function public.eliminar_posiciones_si_libres(uuid[])       from public, anon;
revoke execute on function public.guardar_posicion(uuid, text, date, text, timestamptz) from public, anon;

grant execute on function public.ajustar_nichos_zona(uuid, integer)          to authenticated;
grant execute on function public.eliminar_posiciones_si_libres(uuid[])       to authenticated;
grant execute on function public.guardar_posicion(uuid, text, date, text, timestamptz) to authenticated;
