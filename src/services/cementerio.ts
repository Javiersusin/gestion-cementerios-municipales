import { supabase } from "@/lib/supabase";
import type { Position, Slot, Unit, UnitType, Zone, ZoneColorKey } from "@/types";

type DbPosicion =
  | "abajo_izda"
  | "abajo_dcha"
  | "arriba_izda"
  | "arriba_dcha"
  | "centro";
type DbTipo = "columbario" | "nicho";

interface ZonaRow {
  id: string;
  nombre: string;
  color: string;
}

interface PersonaRow {
  nombre: string;
  fecha: string | null;
  notas: string | null;
}

interface PosicionRow {
  id: string;
  unidad_id: string;
  posicion: DbPosicion;
  updated_at: string;
  /** Relación many-to-one de PostgREST: objeto, o array en algunas versiones. */
  personas: PersonaRow | PersonaRow[] | null;
}

interface UnidadRow {
  id: string;
  zona_id: string | null;
  numero: number;
  tipo: DbTipo;
  etiqueta: string | null;
  posiciones?: PosicionRow[] | null;
}

interface UnidadBaseRow {
  id: string;
  zona_id: string | null;
  numero: number;
  tipo: DbTipo;
  etiqueta: string | null;
}

interface PosicionGuardadaRow {
  id: string;
  unidad_id: string;
  posicion: DbPosicion;
  updated_at: string;
}

// ── Resultados de las RPC (devueltas como jsonb) ────────────────────────────

/** Resultado de `ajustar_nichos_zona`: creación/borrado atómico de una zona. */
export interface AjusteZonaResult {
  antes: number;
  despues: number;
  creados: number;
  borrados: number;
  /** Número del nicho ocupado que impide reducir más, o `null` si no hay. */
  bloqueado_en: number | null;
}

/** Estado de una posición tal y como está ahora en la base de datos. */
export interface PosicionGuardada {
  name: string | null;
  date: string | null;
  notes: string | null;
  updatedAt: string;
}

/**
 * Resultado de `guardar_posicion` (control optimista por `updated_at`):
 *  - `ok`           → guardado; `posicion` lleva los valores y la marca NUEVOS.
 *  - `conflicto`    → otro usuario guardó antes; NO se escribió nada y
 *                     `posicion` lleva los valores ACTUALES de la BD.
 *  - `no_encontrada`→ la fila ya no existe (p. ej. se borró la unidad).
 */
export type GuardarPosicionResult =
  | { estado: "ok"; posicion: PosicionGuardada }
  | { estado: "conflicto"; posicion: PosicionGuardada }
  | { estado: "no_encontrada" };

function toPosicionGuardada(row: Record<string, unknown>): PosicionGuardada {
  return {
    name: (row.nombre as string | null) ?? null,
    date: (row.fecha as string | null) ?? null,
    notes: (row.notas as string | null) ?? null,
    updatedAt: (row.updated_at as string | null) ?? "",
  };
}

const POSITION_TO_DB: Record<Position, DbPosicion> = {
  "Abajo Izquierda": "abajo_izda",
  "Abajo Derecha": "abajo_dcha",
  "Arriba Izquierda": "arriba_izda",
  "Arriba Derecha": "arriba_dcha",
  Centro: "centro",
};

const DB_TO_POSITION: Record<DbPosicion, Position> = {
  abajo_izda: "Abajo Izquierda",
  abajo_dcha: "Abajo Derecha",
  arriba_izda: "Arriba Izquierda",
  arriba_dcha: "Arriba Derecha",
  centro: "Centro",
};

const SLOT_ORDER: Record<Position, number> = {
  "Arriba Izquierda": 0,
  "Arriba Derecha": 1,
  "Abajo Izquierda": 2,
  "Abajo Derecha": 3,
  Centro: 4,
};

function toUnitType(tipo: DbTipo): UnitType {
  return tipo === "columbario" ? "Columbario" : "Nicho";
}

function getPersona(row: PosicionRow): PersonaRow | null {
  if (!row.personas) return null;
  return Array.isArray(row.personas) ? (row.personas[0] ?? null) : row.personas;
}

function rowToSlot(row: PosicionRow, unidadId: string): Slot {
  const persona = getPersona(row);
  return {
    id: row.id,
    unitId: unidadId,
    position: DB_TO_POSITION[row.posicion],
    name: persona?.nombre ?? null,
    date: persona?.fecha ?? null,
    notes: persona?.notas ?? null,
    updatedAt: row.updated_at,
  };
}

function mapUnidad(row: UnidadRow): Unit {
  const slots = (row.posiciones ?? [])
    .map((posicion) => rowToSlot(posicion, row.id))
    .sort((a, b) => SLOT_ORDER[a.position] - SLOT_ORDER[b.position]);

  return {
    id: row.id,
    type: toUnitType(row.tipo),
    number: row.numero,
    zoneId: row.zona_id,
    slots,
    label: row.etiqueta ?? "",
  };
}

// ── Zonas ───────────────────────────────────────────────────────────────────

export async function fetchZones(): Promise<Zone[]> {
  const { data, error } = await supabase
    .from("zonas")
    .select("id, nombre, color")
    .order("created_at");

  if (error) throw error;

  return (data as ZonaRow[]).map((z) => ({
    id: z.id,
    name: z.nombre,
    colorKey: z.color as Zone["colorKey"],
  }));
}

export async function createZone(name: string, color?: string): Promise<Zone> {
  const { data, error } = await supabase
    .from("zonas")
    .insert(color ? { nombre: name, color } : { nombre: name })
    .select("id, nombre, color")
    .single();

  if (error) throw error;
  const row = data as ZonaRow;
  return { id: row.id, name: row.nombre, colorKey: row.color as Zone["colorKey"] };
}

export async function updateZone(
  id: string,
  values: { nombre?: string; color?: string }
): Promise<void> {
  const { error } = await supabase.from("zonas").update(values).eq("id", id);
  if (error) throw error;
}

// ── Unidades ────────────────────────────────────────────────────────────────

/**
 * PostgREST devuelve como máximo 1000 filas por petición (su `max-rows`).
 * Leemos unidades y posiciones por páginas hasta vaciar cada tabla.
 */
const PAGE_SIZE = 1000;

async function fetchAllRows<T>(table: "unidades" | "posiciones", columns: string): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order("created_at")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;

    const page = data as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }

  return rows;
}

export async function fetchUnits(): Promise<Unit[]> {
  const [unidadRows, posicionRows] = await Promise.all([
    fetchAllRows<UnidadBaseRow>(
      "unidades",
      "id, zona_id, numero, tipo, etiqueta, created_at"
    ),
    fetchAllRows<PosicionRow>(
      "posiciones",
      "id, unidad_id, posicion, updated_at, personas(nombre, fecha, notas)"
    ),
  ]);

  const posicionesPorUnidad = new Map<string, PosicionRow[]>();
  for (const row of posicionRows) {
    const list = posicionesPorUnidad.get(row.unidad_id);
    if (list) list.push(row);
    else posicionesPorUnidad.set(row.unidad_id, [row]);
  }

  return unidadRows.map((unidad) =>
    mapUnidad({
      ...unidad,
      posiciones: posicionesPorUnidad.get(unidad.id) ?? [],
    })
  );
}

/**
 * Guarda los tres campos editables de una posición.
 *
 * `expectedUpdatedAt` es la marca que se LEYÓ al abrir la ficha: si otro
 * usuario guardó antes, la RPC devuelve `conflicto` con los valores actuales
 * y no escribe nada (control optimista, sin "última escritura gana").
 */
export async function saveSlot(
  slotId: string,
  values: { name: string | null; date: string | null; notes: string | null },
  expectedUpdatedAt: string | null
): Promise<GuardarPosicionResult> {
  return guardarPosicion(slotId, values, expectedUpdatedAt);
}

/** Vacia una posición (mismo control optimista que `saveSlot`). */
export async function clearSlot(
  slotId: string,
  expectedUpdatedAt: string | null
): Promise<GuardarPosicionResult> {
  return guardarPosicion(slotId, { name: null, date: null, notes: null }, expectedUpdatedAt);
}

async function guardarPosicion(
  slotId: string,
  values: { name: string | null; date: string | null; notes: string | null },
  expectedUpdatedAt: string | null
): Promise<GuardarPosicionResult> {
  const { data, error } = await supabase.rpc("guardar_posicion", {
    p_id: slotId,
    p_nombre: values.name,
    p_fecha: values.date,
    p_notas: values.notes,
    p_esperado_updated_at: expectedUpdatedAt,
  });

  if (error) throw error;

  const row = data as { estado?: string } & Record<string, unknown> | null;
  if (!row || row.estado === "no_encontrada") return { estado: "no_encontrada" };

  const posicion = toPosicionGuardada(row);
  return row.estado === "conflicto" ? { estado: "conflicto", posicion } : { estado: "ok", posicion };
}

function mapUnidades(rows: UnidadRow[]): Unit[] {
  return rows.map(mapUnidad);
}

/** Crea una unidad nueva (columbario o nicho) con sus 4 posiciones vacías. */
export async function createUnit(input: {
  type: UnitType;
  number: number;
  zoneId: string | null;
}): Promise<Unit> {
  const tipo: DbTipo = input.type === "Columbario" ? "columbario" : "nicho";

  // PostgREST local no admite INSERT anidado en `unidades`, así que la RPC
  // crea la unidad y sus cuatro posiciones de forma atómica.
  const { data, error } = await supabase.rpc("crear_unidades", {
    p_zona_id: input.zoneId,
    p_tipo: tipo,
    p_numeros: [input.number],
  });

  if (error) throw error;

  const units = mapUnidades((data as UnidadRow[] | null) ?? []);
  const unit = units[0];
  if (!unit) throw new Error("La RPC crear_unidades no devolvió la unidad creada");
  return unit;
}

/**
 * Crea columbarios en los números indicados (una única RPC atómica).
 * El frontend calcula primero los huecos libres y luego los números
 * consecutivos a partir del máximo. La RPC asigna la zona NOZONA a los
 * columbarios generales.
 */
export async function createColumbariosAt(numbers: number[]): Promise<Unit[]> {
  if (numbers.length === 0) return [];

  const { data, error } = await supabase.rpc("crear_unidades", {
    p_zona_id: null,
    p_tipo: "columbario",
    p_numeros: numbers,
  });

  if (error) throw error;

  const units = mapUnidades((data as UnidadRow[] | null) ?? []);
  // Ordenar por número para que el toast y el estado queden coherentes
  return units.sort((a, b) => a.number - b.number);
}

/** Guarda la etiqueta/comentario de una unidad (una única fila en `unidades`). */
export async function setUnitLabel(unit: Unit, etiqueta: string): Promise<void> {
  const { error } = await supabase.from("unidades").update({ etiqueta }).eq("id", unit.id);
  if (error) throw error;
}

/**
 * Elimina posiciones (p. ej. la quinta) SOLO si están libres.
 *
 * La comprobación la hace la RPC dentro de la MISMA transacción que el
 * borrado: si alguna está ocupada lanza `R0001` y no se borra NADA.
 * Devuelve el número de filas borradas.
 */
export async function deleteSlotsIfFree(slotIds: string[]): Promise<number> {
  if (slotIds.length === 0) return 0;

  const { data, error } = await supabase.rpc("eliminar_posiciones_si_libres", {
    p_ids: slotIds,
  });
  if (error) throw error;

  const row = data as { borradas?: number } | null;
  return row?.borradas ?? 0;
}

/**
 * Elimina una unidad completa (con sus posiciones) SOLO si está libre.
 * La RPC comprueba y borra en la misma transacción; si hay alguna posición
 * ocupada lanza `R0001` y no borra nada.
 */
export async function deleteUnitIfFree(unitId: string): Promise<number> {
  const { data, error } = await supabase.rpc("eliminar_unidad_si_libre", {
    p_unidad_id: unitId,
  });
  if (error) throw error;

  const row = data as { eliminada?: boolean; posiciones?: number } | null;
  return row?.eliminada ? (row.posiciones ?? 0) : 0;
}

/**
 * Ajusta el número de nichos de una zona en UNA sola transacción.
 * Si reducir hasta `objetivo` choca con un nicho ocupado, no se borra nada y
 * `bloqueado_en` indica su número. Devuelve el recuento y el estado final.
 */
export async function ajustarNichosZona(
  zoneId: string,
  objetivo: number
): Promise<AjusteZonaResult> {
  const { data, error } = await supabase.rpc("ajustar_nichos_zona", {
    p_zona_id: zoneId,
    p_objetivo: objetivo,
  });
  if (error) throw error;

  return data as AjusteZonaResult;
}

/** Añade la quinta posición (centro) a una unidad existente. */
export async function addFifthSlot(unit: Unit): Promise<Slot> {
  const { data, error } = await supabase
    .from("posiciones")
    .insert({
      unidad_id: unit.id,
      posicion: "centro",
    })
    .select("id, unidad_id, posicion, updated_at")
    .single();

  if (error) throw error;
  const row = data as PosicionGuardadaRow;
  return {
    id: row.id,
    unitId: unit.id,
    position: DB_TO_POSITION[row.posicion],
    name: null,
    date: null,
    notes: null,
    updatedAt: row.updated_at,
  };
}
