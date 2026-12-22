import { POSITIONS, type Slot, type Unit, type Zone } from "@/types";

function makeSlots(prefix: string, unitId: string, occupant?: { name: string; date: string; notes: string }): Slot[] {
  return POSITIONS.map((position, index) => ({
    id: `${prefix}-${index + 1}`,
    unitId,
    position,
    name: index === 0 && occupant ? occupant.name : null,
    date: index === 0 && occupant ? occupant.date : null,
    notes: index === 0 && occupant ? occupant.notes : null,
    // `updated_at` leído de la BD: es la marca que se reenvía al guardar para
    // detectar que otro usuario escribió antes (control optimista).
    updatedAt: `2024-01-01T10:00:0${index}.000000+00:00`,
  }));
}

export const zonesFixture: Zone[] = [
  { id: "z1", name: "Patio Norte", colorKey: "emerald" },
  { id: "z2", name: "Patio Sur", colorKey: "blue" },
];

export const unitsFixture: Unit[] = [
  {
    id: "general:columbario:1",
    type: "Columbario",
    number: 1,
    zoneId: null,
    label: "",
    slots: makeSlots("c1", "general:columbario:1"),
  },
  {
    id: "z1:nicho:1",
    type: "Nicho",
    number: 1,
    zoneId: "z1",
    label: "Fila primera",
    slots: makeSlots("n1", "z1:nicho:1", {
      name: "José Ñandú",
      date: "2021-06-15",
      notes: "Nota de prueba",
    }),
  },
  {
    id: "z2:nicho:1",
    type: "Nicho",
    number: 1,
    zoneId: "z2",
    label: "",
    slots: makeSlots("n2", "z2:nicho:1"),
  },
];
