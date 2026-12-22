-- ============================================================================
-- Migración 0003 — Endurecimiento de seguridad + etiqueta de unidad.
-- Ejecutar en Supabase: SQL Editor o `supabase db push`.
-- ============================================================================

-- ── 1) Hardening: quitar a `anon` todo privilegio directo sobre las tablas ──
-- Defensa en profundidad: aunque RLS ya bloquea a usuarios no autenticados,
-- revocamos también los permisos a nivel de tabla para que cualquier consulta
-- del rol anon falle antes de llegar a las políticas.
-- (Los usuarios autenticados conservan sus permisos vía el rol `authenticated`.)

revoke all on public.zonas  from anon;
revoke all on public.nichos from anon;

-- La función trigger no debe ser ejecutable directamente por nadie salvo el sistema
revoke all on all functions in schema public from anon;
revoke all on all functions in schema public from authenticated;

-- ── 2) Etiqueta / comentario editable por unidad ────────────────────────────
-- Cada unidad (columbario o nicho N.º X en una zona) se representa como un
-- grupo de filas en `nichos` (una por posición). La etiqueta se guarda en todas
-- las filas del grupo y el frontend la mantiene sincronizada al editarla.
-- Por defecto va vacía ('').

alter table public.nichos add column if not exists etiqueta text not null default '';
