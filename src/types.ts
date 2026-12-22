export type UnitType = "Columbario" | "Nicho";

export type Position =
  | "Arriba Izquierda"
  | "Arriba Derecha"
  | "Abajo Izquierda"
  | "Abajo Derecha"
  // Quinta posición opcional (se activa por unidad desde los ajustes)
  | "Centro";

/** Las 4 posiciones base con las que se crea toda unidad. */
export const POSITIONS: Position[] = [
  "Arriba Izquierda",
  "Arriba Derecha",
  "Abajo Izquierda",
  "Abajo Derecha",
];

export type ZoneColorKey = "blue" | "emerald" | "amber" | "violet" | "rose" | "teal";

export const ZONE_COLOR_KEYS: ZoneColorKey[] = ["blue", "emerald", "amber", "violet", "rose", "teal"];

export interface Zone {
  id: string;
  name: string;
  colorKey: ZoneColorKey;
}

export interface Slot {
  id: string;
  unitId: string;
  position: Position;
  name: string | null;
  date: string | null;
  notes: string | null;
  /**
   * `updated_at` de la fila tal y como lo devolvió PostgREST (cadena ISO con
   * microsegundos). Se reenvía SIN convertir al guardar: es la marca que usa la
   * base de datos para detectar que otro usuario guardó antes (control
   * optimista). Pasarla por `new Date()` perdería precisión y saltaría un
   * conflicto falso.
   */
  updatedAt: string;
}

export interface Unit {
  id: string;
  type: UnitType;
  number: number;
  zoneId: string | null; // null for Columbarios (general, no zone)
  slots: Slot[];
  /** Comentario libre de la unidad (título, nombre, nota...). Vacío por defecto. */
  label: string;
}
