// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

// Se sustituye el cliente real por un doble encadenable. La lógica del
// servicio (mapeo, agrupación y payloads) es la de producción.
vi.mock("@/lib/supabase", async () => {
  const { createFakeSupabase } = await import("../helpers/fake-supabase");
  const fake = createFakeSupabase();
  return { supabase: fake.client, __fake: fake };
});

import * as supabaseModule from "@/lib/supabase";
import {
  ajustarNichosZona,
  addFifthSlot,
  clearSlot,
  createColumbariosAt,
  createUnit,
  createZone,
  deleteSlotsIfFree,
  deleteUnitIfFree,
  fetchUnits,
  fetchZones,
  saveSlot,
  setUnitLabel,
  updateZone,
} from "@/services/cementerio";
import type { Unit } from "@/types";
import { unidadRow, type FakeSupabase } from "../helpers/fake-supabase";

const fake = (supabaseModule as unknown as { __fake: FakeSupabase }).__fake;

beforeEach(() => {
  fake.reset();
});

describe("fetchZones", () => {
  it("mapea las filas de PostgREST al modelo Zone", async () => {
    fake.respondWith(() => ({
      data: [
        { id: "z1", nombre: "Patio Norte", color: "emerald" },
        { id: "z2", nombre: "Patio Sur", color: "blue" },
      ],
      error: null,
    }));

    const zones = await fetchZones();

    expect(zones).toEqual([
      { id: "z1", name: "Patio Norte", colorKey: "emerald" },
      { id: "z2", name: "Patio Sur", colorKey: "blue" },
    ]);
    expect(fake.calls[0]).toMatchObject({
      table: "zonas",
      operation: "select",
      orders: ["created_at"],
    });
  });

  it("propaga el error de PostgREST", async () => {
    fake.respondWith(() => ({ data: null, error: { message: "permission denied", code: "42501" } }));

    await expect(fetchZones()).rejects.toMatchObject({ code: "42501" });
  });
});

describe("fetchUnits", () => {
  it("une unidades, posiciones y personas y ordena las posiciones", async () => {
    const unidad = unidadRow({
      id: "u1",
      zonaId: "z1",
      numero: 3,
      etiqueta: "Familia QA",
      idPrefix: "r",
      persona: { nombre: "Persona QA", fecha: "2020-01-01", notas: "Nota" },
    });
    const posicionesDesordenadas = [
      unidad.posiciones[3],
      unidad.posiciones[0],
      unidad.posiciones[2],
      unidad.posiciones[1],
    ];

    fake.respondWith((call) => {
      if (call.table === "unidades") {
        return { data: [{ ...unidad, posiciones: undefined }], error: null };
      }
      if (call.table === "posiciones") {
        return { data: posicionesDesordenadas, error: null };
      }
      return { data: [], error: null };
    });

    const units = await fetchUnits();

    expect(units).toHaveLength(1);
    expect(units[0]).toMatchObject({
      id: "u1",
      type: "Nicho",
      number: 3,
      zoneId: "z1",
      label: "Familia QA",
    });
    expect(units[0].slots.map((slot) => slot.position)).toEqual([
      "Arriba Izquierda",
      "Arriba Derecha",
      "Abajo Izquierda",
      "Abajo Derecha",
    ]);
    expect(units[0].slots[0]).toMatchObject({
      id: "r-2",
      unitId: "u1",
      name: "Persona QA",
      date: "2020-01-01",
      notes: "Nota",
    });
    // La marca `updated_at` viaja hasta el Slot: es con la que se detectan los
    // conflictos al guardar.
    expect(units[0].slots[0].updatedAt).toBe("2024-01-01T10:00:00.000000+00:00");
  });

  it("mapea un columbario general en la zona NOZONA", async () => {
    const unidad = unidadRow({
      id: "u-g",
      zonaId: "z-nozona",
      numero: 2,
      tipo: "columbario",
      idPrefix: "g",
    });
    fake.respondWith((call) => ({
      data: call.table === "unidades" ? [{ ...unidad, posiciones: undefined }] : unidad.posiciones,
      error: null,
    }));

    const [unit] = await fetchUnits();

    expect(unit.id).toBe("u-g");
    expect(unit.type).toBe("Columbario");
    expect(unit.zoneId).toBe("z-nozona");
  });

  it("pagina la lectura para superar el límite de 1000 filas de PostgREST", async () => {
    const pageOne = Array.from({ length: 1001 }, (_, i) => ({
      id: `u-${i}`,
      zona_id: "z1",
      numero: i + 1,
      tipo: "nicho",
      etiqueta: "",
    }));

    fake.respondWith((call) => {
      if (call.table === "posiciones") return { data: [], error: null };
      if (call.range && call.range[0] > 0) {
        return { data: pageOne.slice(1000), error: null };
      }
      return { data: pageOne.slice(0, 1000), error: null };
    });

    const units = await fetchUnits();

    expect(units).toHaveLength(1001);
    expect(fake.calls.map((call) => [call.table, call.range])).toEqual([
      ["unidades", [0, 999]],
      ["posiciones", [0, 999]],
      ["unidades", [1000, 1999]],
    ]);
  });
});

describe("createUnit", () => {
  it("crea la unidad con sus 4 posiciones base mediante la RPC y la devuelve mapeada", async () => {
    const row = unidadRow({
      id: "u7",
      zonaId: "z1",
      numero: 7,
      idPrefix: "new",
    });
    fake.respondRpcWith(() => ({ data: [row], error: null }));

    const unit = await createUnit({ type: "Nicho", number: 7, zoneId: "z1" });

    expect(fake.rpcCalls[0]).toEqual({
      fn: "crear_unidades",
      args: { p_zona_id: "z1", p_tipo: "nicho", p_numeros: [7] },
    });
    expect(fake.calls).toHaveLength(0);
    expect(unit).toMatchObject({ id: "u7", type: "Nicho", number: 7 });
    expect(unit.slots).toHaveLength(4);
  });
});

describe("saveSlot (control optimista por updated_at)", () => {
  it("llama a la RPC con los tres campos y la marca que se leyó", async () => {
    fake.respondRpcWith(() => ({
      data: {
        estado: "ok",
        nombre: "Persona QA",
        fecha: "2024-02-29",
        notas: "Nota",
        updated_at: "2024-02-29T10:00:00.000001+00:00",
      },
      error: null,
    }));

    const resultado = await saveSlot(
      "slot-1",
      { name: "Persona QA", date: "2024-02-29", notes: "Nota" },
      "2024-02-29T09:00:00.000000+00:00"
    );

    expect(fake.rpcCalls).toHaveLength(1);
    expect(fake.rpcCalls[0]).toEqual({
      fn: "guardar_posicion",
      args: {
        p_id: "slot-1",
        p_nombre: "Persona QA",
        p_fecha: "2024-02-29",
        p_notas: "Nota",
        p_esperado_updated_at: "2024-02-29T09:00:00.000000+00:00",
      },
    });
    // Nada de escritura directa sobre la tabla: el guardado pasa por la RPC.
    expect(fake.calls).toHaveLength(0);
    expect(resultado).toEqual({
      estado: "ok",
      posicion: {
        name: "Persona QA",
        date: "2024-02-29",
        notes: "Nota",
        updatedAt: "2024-02-29T10:00:00.000001+00:00",
      },
    });
  });

  it("devuelve 'conflicto' con los valores actuales si otro guardó antes", async () => {
    fake.respondRpcWith(() => ({
      data: {
        estado: "conflicto",
        nombre: "Otro Usuario",
        fecha: null,
        notas: null,
        updated_at: "2024-02-29T11:00:00.000002+00:00",
      },
      error: null,
    }));

    const resultado = await saveSlot(
      "slot-1",
      { name: "Persona QA", date: null, notes: null },
      "2024-02-29T09:00:00.000000+00:00"
    );

    expect(resultado).toEqual({
      estado: "conflicto",
      posicion: {
        name: "Otro Usuario",
        date: null,
        notes: null,
        updatedAt: "2024-02-29T11:00:00.000002+00:00",
      },
    });
    expect(fake.calls).toHaveLength(0);
  });

  it("devuelve 'no_encontrada' si la posición ya no existe", async () => {
    fake.respondRpcWith(() => ({ data: { estado: "no_encontrada" }, error: null }));

    const resultado = await saveSlot("slot-1", { name: null, date: null, notes: null }, null);

    expect(resultado).toEqual({ estado: "no_encontrada" });
  });

  it("propaga el error de la RPC", async () => {
    fake.respondRpcWith(() => ({
      data: null,
      error: { message: "permission denied", code: "42501" },
    }));

    await expect(
      saveSlot("slot-1", { name: null, date: null, notes: null }, null)
    ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("setUnitLabel", () => {
  it("actualiza la etiqueta de la unidad por su id", async () => {
    const unit = {
      id: "u1",
      type: "Columbario",
      number: 1,
      zoneId: null,
      label: "",
      slots: [],
    } satisfies Unit;

    fake.respondWith(() => ({ data: null, error: null }));

    await setUnitLabel(unit, "Familia QA");

    expect(fake.calls[0]).toMatchObject({
      table: "unidades",
      operation: "update",
      payload: { etiqueta: "Familia QA" },
      filters: [{ operator: "eq", column: "id", value: "u1" }],
    });
  });
});

describe("createZone / updateZone", () => {
  it("crea una zona con color y la mapea", async () => {
    fake.respondWith(() => ({
      data: { id: "z9", nombre: "Patio QA", color: "violet" },
      error: null,
    }));

    const zone = await createZone("Patio QA", "violet");

    expect(fake.calls[0]).toMatchObject({
      table: "zonas",
      operation: "insert",
      payload: { nombre: "Patio QA", color: "violet" },
      single: true,
    });
    expect(zone).toEqual({ id: "z9", name: "Patio QA", colorKey: "violet" });
  });

  it("actualiza una zona por id", async () => {
    fake.respondWith(() => ({ data: null, error: null }));

    await updateZone("z1", { nombre: "Patio Norte 2", color: "rose" });

    expect(fake.calls[0]).toMatchObject({
      table: "zonas",
      operation: "update",
      payload: { nombre: "Patio Norte 2", color: "rose" },
      filters: [{ operator: "eq", column: "id", value: "z1" }],
    });
  });
});

describe("clearSlot", () => {
  it("vacía nombre, fecha y notas a través de la misma RPC, con su marca", async () => {
    fake.respondRpcWith(() => ({
      data: {
        estado: "ok",
        nombre: null,
        fecha: null,
        notas: null,
        updated_at: "2024-02-29T12:00:00.000003+00:00",
      },
      error: null,
    }));

    const resultado = await clearSlot("slot-1", "2024-02-29T09:00:00.000000+00:00");

    expect(fake.rpcCalls[0]).toEqual({
      fn: "guardar_posicion",
      args: {
        p_id: "slot-1",
        p_nombre: null,
        p_fecha: null,
        p_notas: null,
        p_esperado_updated_at: "2024-02-29T09:00:00.000000+00:00",
      },
    });
    expect(resultado).toEqual({
      estado: "ok",
      posicion: { name: null, date: null, notes: null, updatedAt: "2024-02-29T12:00:00.000003+00:00" },
    });
    expect(fake.calls).toHaveLength(0);
  });
});

describe("createColumbariosAt", () => {
  it("crea las unidades mediante una única RPC ordenadas por número", async () => {
    const rows = [
      unidadRow({ id: "c3", zonaId: "z-nozona", numero: 3, tipo: "columbario", idPrefix: "c3" }),
      unidadRow({ id: "c2", zonaId: "z-nozona", numero: 2, tipo: "columbario", idPrefix: "c2" }),
    ];
    fake.respondRpcWith(() => ({ data: rows, error: null }));

    const units = await createColumbariosAt([2, 3]);

    expect(fake.rpcCalls[0]).toEqual({
      fn: "crear_unidades",
      args: { p_zona_id: null, p_tipo: "columbario", p_numeros: [2, 3] },
    });
    expect(fake.calls).toHaveLength(0);
    expect(units.map((unit) => unit.number)).toEqual([2, 3]);
    expect(units.every((unit) => unit.type === "Columbario" && unit.slots.length === 4)).toBe(true);
    expect(units.every((unit) => unit.zoneId === "z-nozona")).toBe(true);
  });

  it("no llama a la API si no hay números", async () => {
    await expect(createColumbariosAt([])).resolves.toEqual([]);
    expect(fake.calls).toHaveLength(0);
    expect(fake.rpcCalls).toHaveLength(0);
  });
});

describe("addFifthSlot", () => {
  it("inserta la posición centro en la unidad y la devuelve mapeada", async () => {
    fake.respondWith(() => ({
      data: {
        id: "s5",
        unidad_id: "u1",
        posicion: "centro",
        updated_at: "2024-02-01T10:00:00.000000+00:00",
      },
      error: null,
    }));
    const unit = {
      id: "u1",
      type: "Nicho",
      number: 1,
      zoneId: "z1",
      label: "",
      slots: [],
    } satisfies Unit;

    const slot = await addFifthSlot(unit);

    expect(fake.calls[0]).toMatchObject({
      table: "posiciones",
      operation: "insert",
      payload: { unidad_id: "u1", posicion: "centro" },
      single: true,
    });
    expect(slot).toMatchObject({
      id: "s5",
      position: "Centro",
      unitId: "u1",
      updatedAt: "2024-02-01T10:00:00.000000+00:00",
    });
  });
});

describe("deleteSlotsIfFree (borrado de posiciones comprobado en la transacción)", () => {
  it("pide el borrado de las posiciones en una sola RPC", async () => {
    fake.respondRpcWith(() => ({ data: { comprobadas: 4, borradas: 4 }, error: null }));

    const borradas = await deleteSlotsIfFree(["a", "b", "c", "d"]);

    expect(fake.rpcCalls[0]).toEqual({
      fn: "eliminar_posiciones_si_libres",
      args: { p_ids: ["a", "b", "c", "d"] },
    });
    // Sin DELETE directo: la comprobación de que están libres vive en la RPC.
    expect(fake.calls).toHaveLength(0);
    expect(borradas).toBe(4);
  });

  it("propaga el error R0001 cuando hay posiciones ocupadas", async () => {
    fake.respondRpcWith(() => ({
      data: null,
      error: { message: "Hay posiciones ocupadas: vacíalas antes de borrarlas", code: "R0001" },
    }));

    await expect(deleteSlotsIfFree(["a"])).rejects.toMatchObject({ code: "R0001" });
  });

  it("no llama a la API si no hay identificadores", async () => {
    await expect(deleteSlotsIfFree([])).resolves.toBe(0);
    expect(fake.rpcCalls).toHaveLength(0);
  });
});

describe("deleteUnitIfFree (borrado de una unidad completa)", () => {
  it("llama a la RPC con el id de la unidad y devuelve sus posiciones borradas", async () => {
    fake.respondRpcWith(() => ({ data: { eliminada: true, posiciones: 4 }, error: null }));

    const borradas = await deleteUnitIfFree("u1");

    expect(fake.rpcCalls[0]).toEqual({
      fn: "eliminar_unidad_si_libre",
      args: { p_unidad_id: "u1" },
    });
    expect(fake.calls).toHaveLength(0);
    expect(borradas).toBe(4);
  });

  it("propaga el error R0001 cuando la unidad tiene posiciones ocupadas", async () => {
    fake.respondRpcWith(() => ({
      data: null,
      error: { message: "Hay posiciones ocupadas: vacíalas antes de borrarla", code: "R0001" },
    }));

    await expect(deleteUnitIfFree("u1")).rejects.toMatchObject({ code: "R0001" });
  });
});

describe("ajustarNichosZona (ajuste atómico de una zona)", () => {
  it("envía la zona y el objetivo a la RPC y devuelve el recuento", async () => {
    fake.respondRpcWith(() => ({
      data: { antes: 3, despues: 5, creados: 2, borrados: 0, bloqueado_en: null },
      error: null,
    }));

    const ajuste = await ajustarNichosZona("z1", 5);

    expect(fake.rpcCalls[0]).toEqual({
      fn: "ajustar_nichos_zona",
      args: { p_zona_id: "z1", p_objetivo: 5 },
    });
    expect(fake.calls).toHaveLength(0);
    expect(ajuste).toEqual({ antes: 3, despues: 5, creados: 2, borrados: 0, bloqueado_en: null });
  });

  it("recoge bloqueado_en cuando un nicho ocupado impide reducir", async () => {
    fake.respondRpcWith(() => ({
      data: { antes: 5, despues: 5, creados: 0, borrados: 0, bloqueado_en: 5 },
      error: null,
    }));

    const ajuste = await ajustarNichosZona("z1", 3);

    expect(ajuste.bloqueado_en).toBe(5);
    expect(ajuste.borrados).toBe(0);
    expect(ajuste.despues).toBe(5);
  });
});
