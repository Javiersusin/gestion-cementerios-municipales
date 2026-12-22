-- Datos ficticios SOLO para el Supabase local de pruebas.
-- Se cargan al ejecutar `supabase db reset` (config: [db.seed]).
-- No usar nombres ni fechas reales.

insert into public.zonas (nombre, color)
values ('Zona Demo', 'teal');

-- Un nicho de 4 posiciones, con una persona en la posición superior izquierda.
insert into public.personas (nombre, fecha, notas)
values ('Persona de Ejemplo', date '2020-01-01', null);

insert into public.unidades (zona_id, numero, tipo, etiqueta)
select z.id, 1, 'nicho', 'Fila demo'
  from public.zonas z
 where z.nombre = 'Zona Demo';

insert into public.posiciones (unidad_id, posicion, persona_id)
select u.id,
       p.posicion::public.posicion_nicho,
       case
         when p.posicion = 'arriba_izda'
           then (select id from public.personas where nombre = 'Persona de Ejemplo')
       end
  from public.unidades u
  join public.zonas z on z.id = u.zona_id
 cross join (values ('arriba_izda'), ('arriba_dcha'), ('abajo_izda'), ('abajo_dcha'))
       as p(posicion)
 where z.nombre = 'Zona Demo'
   and u.tipo = 'nicho'
   and u.numero = 1;

-- Un columbario general (zona NOZONA), con sus 4 posiciones vacías.
with nueva as (
  insert into public.unidades (zona_id, numero, tipo)
  select z.id, 1, 'columbario'
    from public.zonas z
   where z.nombre = 'NOZONA'
  returning id
)
insert into public.posiciones (unidad_id, posicion)
select nueva.id, p.posicion::public.posicion_nicho
  from nueva
 cross join (values ('arriba_izda'), ('arriba_dcha'), ('abajo_izda'), ('abajo_dcha'))
       as p(posicion);
