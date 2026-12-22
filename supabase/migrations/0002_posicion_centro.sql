-- ============================================================================
-- Migración 0002 — Quinta posición opcional para columbarios y nichos.
-- Añade el valor 'centro' al enum de posiciones. Las unidades siguen
-- creándose con sus 4 posiciones base; la quinta se añade por unidad
-- desde los ajustes (engranaje) de cada tarjeta.
-- Ejecutar en Supabase: SQL Editor o `supabase db push`.
-- ============================================================================

alter type public.posicion_nicho add value if not exists 'centro' after 'arriba_dcha';
