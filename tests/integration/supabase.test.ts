// @vitest-environment node
import { createClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testAnonKey, testUrl } from "../helpers/env";

// Estas pruebas hablan con el Supabase LOCAL (Docker). `tests/helpers/env.ts`
// aborta si la URL no es localhost, así que no pueden tocar producción.
//
// Requisitos:
//   supabase start
//   supabase db reset
//   pnpm test:integration

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
};

const anon = createClient(testUrl, testAnonKey, clientOptions);
const client = createClient(testUrl, testAnonKey, clientOptions);

const suffix = Date.now().toString(36);
const password = "Test1234!";
let zoneId = "";

interface PosicionCreada {
  id: string;
  posicion: string;
}

interface UnidadCreada {
  id: string;
  posiciones: PosicionCreada[];
}

interface UnidadConPosiciones {
  id: string;
  numero: number;
  tipo: string;
  posiciones: Array<PosicionCreada & { persona_id: string | null }>;
}

/** Crea un nicho con sus 4 posiciones mediante la RPC atómica `crear_unidades`. */
async function crearNicho(zona: string, numero: number): Promise<UnidadCreada> {
  const { data, error } = await client.rpc("crear_unidades", {
    p_zona_id: zona,
    p_tipo: "nicho",
    p_numeros: [numero],
  });

  if (error) throw new Error(`No se pudo crear la unidad: ${error.message}`);
  const unidades = data as UnidadCreada[];
  const unidad = unidades[0];
  if (!unidad) throw new Error("crear_unidades no devolvió ninguna unidad");
  return unidad;
}

async function guardar(
  posicionId: string,
  nombre: string | null,
  fecha: string | null = null,
  notas: string | null = null,
  marca: string | null = null
) {
  return client.rpc("guardar_posicion", {
    p_id: posicionId,
    p_nombre: nombre,
    p_fecha: fecha,
    p_notas: notas,
    p_esperado_updated_at: marca,
  });
}

beforeAll(async () => {
  const reachable = await fetch(`${testUrl}/rest/v1/`, {
    headers: { apikey: testAnonKey },
  })
    .then(() => true)
    .catch(() => false);

  if (!reachable) {
    throw new Error(
      `No hay un Supabase local escuchando en ${testUrl}.\n` +
        `Arranca el stack con: supabase start && supabase db reset`
    );
  }

  const email = `qa-${suffix}@example.test`;

  const { data, error } = await client.auth.signUp({ email, password });
  if (error) throw new Error(`No se pudo crear el usuario de prueba: ${error.message}`);

  if (!data.session) {
    const { error: signInError } = await client.auth.signInWithPassword({ email, password });
    if (signInError) throw new Error(`No se pudo iniciar sesión: ${signInError.message}`);
  }

  const { data: sessionData } = await client.auth.getSession();
  expect(sessionData.session?.user.email).toBe(email);
}, 30000);

afterAll(async () => {
  if (zoneId) {
    await client.from("zonas").delete().eq("id", zoneId);
  }
  await client.auth.signOut();
}, 30000);

describe("API y permisos (Supabase local)", () => {
  let unitId = "";
  let slotIds: string[] = [];

  it("I-01 · un cliente anónimo no puede leer zonas ni las tablas nuevas", async () => {
    for (const tabla of ["zonas", "unidades", "posiciones", "personas"]) {
      const { data, error } = await anon.from(tabla).select("id").limit(1);
      expect(data).toBeNull();
      expect(error).not.toBeNull();
      expect(error?.message.toLowerCase()).toContain("permission denied");
    }
  });

  it("I-02 · un usuario autenticado crea una zona", async () => {
    const { data, error } = await client
      .from("zonas")
      .insert({ nombre: `Zona QA ${suffix}`, color: "violet" })
      .select("id, nombre, color")
      .single();

    expect(error).toBeNull();
    expect(data?.nombre).toBe(`Zona QA ${suffix}`);
    zoneId = data!.id;
  });

  it("I-02b · rechaza una zona con nombre duplicado (UNIQUE)", async () => {
    const { error } = await client
      .from("zonas")
      .insert({ nombre: `Zona QA ${suffix}`, color: "rose" });

    expect(error?.code).toBe("23505");
  });

  it("I-03 · crea una unidad con sus 4 posiciones anidadas", async () => {
    const unidad = await crearNicho(zoneId, 1);
    unitId = unidad.id;
    slotIds = unidad.posiciones.map((p) => p.id);

    expect(slotIds).toHaveLength(4);
    expect(unidad.posiciones.map((p) => p.posicion).sort()).toEqual([
      "abajo_dcha",
      "abajo_izda",
      "arriba_dcha",
      "arriba_izda",
    ]);
  });

  it("I-04 · lee la unidad y la etiqueta arranca vacía por defecto", async () => {
    const { data, error } = await client
      .from("unidades")
      .select("id, numero, etiqueta, posiciones(id, posicion)")
      .eq("zona_id", zoneId)
      .single();

    expect(error).toBeNull();
    expect(data).toMatchObject({ numero: 1, etiqueta: "" });
    expect((data as { posiciones: unknown[] }).posiciones).toHaveLength(4);
  });

  it("I-05 · guarda y recupera los datos de una posición en personas + posiciones", async () => {
    const { data, error } = await guardar(slotIds[0], "Persona QA", "2024-02-29", "Nota QA");

    expect(error).toBeNull();
    expect(data).toMatchObject({
      estado: "ok",
      nombre: "Persona QA",
      fecha: "2024-02-29",
      notas: "Nota QA",
    });

    const { data: fila, error: leerError } = await client
      .from("posiciones")
      .select("personas(nombre, fecha, notas)")
      .eq("id", slotIds[0])
      .single();

    expect(leerError).toBeNull();
    expect(fila).toEqual({
      personas: { nombre: "Persona QA", fecha: "2024-02-29", notas: "Nota QA" },
    });
  });

  it("I-06 · rechaza una posición duplicada en la misma unidad (UNIQUE)", async () => {
    const { error } = await client.from("posiciones").insert({
      unidad_id: unitId,
      posicion: "arriba_izda",
    });

    expect(error?.code).toBe("23505");
  });

  it("I-07 · rechaza cualquier unidad sin zona (zona_id NOT NULL)", async () => {
    for (const tipo of ["nicho", "columbario"] as const) {
      const { error } = await client.from("unidades").insert({
        zona_id: null,
        numero: 99,
        tipo,
      });

      expect(error?.code).toBe("23502");
    }
  });

  it("I-08 · rechaza un número de unidad no positivo", async () => {
    const { error } = await client.from("unidades").insert({
      zona_id: zoneId,
      numero: 0,
      tipo: "nicho",
    });

    expect(error?.code).toBe("23514");
  });

  it("I-09 · borrar la zona elimina unidades, posiciones y personas en cascada", async () => {
    const { data: pos } = await client
      .from("posiciones")
      .select("persona_id")
      .eq("id", slotIds[0])
      .single();
    const personaId = (pos as { persona_id: string }).persona_id;
    expect(personaId).toBeTruthy();

    const { error } = await client.from("zonas").delete().eq("id", zoneId);
    expect(error).toBeNull();

    const { data: unidades } = await client.from("unidades").select("id").eq("zona_id", zoneId);
    expect(unidades).toEqual([]);

    const { data: posiciones } = await client.from("posiciones").select("id").eq("unidad_id", unitId);
    expect(posiciones).toEqual([]);

    const { data: personas } = await client.from("personas").select("id").eq("id", personaId);
    expect(personas).toEqual([]);

    zoneId = "";
  });
});

// ── Migración 0005: esquema normalizado + RPCs ──────────────────────────────

describe("RPCs sobre el esquema normalizado (0005)", () => {
  let zona = "";

  async function unidadesDeLaZona(): Promise<UnidadConPosiciones[]> {
    const { data, error } = await client
      .from("unidades")
      .select("id, numero, tipo, posiciones(id, posicion, persona_id)")
      .eq("zona_id", zona)
      .order("numero");
    if (error) throw new Error(error.message);
    return data as UnidadConPosiciones[];
  }

  beforeAll(async () => {
    const { data, error } = await client
      .from("zonas")
      .insert({ nombre: `Zona QA RPC ${suffix}`, color: "teal" })
      .select("id")
      .single();
    if (error) throw new Error(`No se pudo crear la zona: ${error.message}`);
    zona = data!.id;
    await crearNicho(zona, 1);
  }, 30000);

  afterAll(async () => {
    if (zona) await client.from("zonas").delete().eq("id", zona);
    zona = "";
  }, 30000);

  it("I-10 · ajustar_nichos_zona crea los que faltan con sus 4 posiciones", async () => {
    const { data, error } = await client.rpc("ajustar_nichos_zona", {
      p_zona_id: zona,
      p_objetivo: 3,
    });

    expect(error).toBeNull();
    expect(data).toMatchObject({ antes: 1, despues: 3, creados: 2, borrados: 0, bloqueado_en: null });

    const unidades = await unidadesDeLaZona();
    expect(unidades).toHaveLength(3);
    expect(unidades.flatMap((u) => u.posiciones)).toHaveLength(12);
  });

  it("I-11 · no reduce mientras el nicho de arriba esté ocupado y no borra nada", async () => {
    const unidades = await unidadesDeLaZona();
    const delTres = unidades.find((u) => u.numero === 3)!;
    const { error: ocuparErr } = await guardar(delTres.posiciones[0].id, "Ocupante QA");
    expect(ocuparErr).toBeNull();

    const { data, error } = await client.rpc("ajustar_nichos_zona", {
      p_zona_id: zona,
      p_objetivo: 1,
    });

    expect(error).toBeNull();
    expect(data).toMatchObject({ antes: 3, despues: 3, creados: 0, borrados: 0, bloqueado_en: 3 });
    expect(await unidadesDeLaZona()).toHaveLength(3);
  });

  it("I-12 · reduce hasta el objetivo cuando todo está libre y limpia la persona", async () => {
    const unidades = await unidadesDeLaZona();
    const delTres = unidades.find((u) => u.numero === 3)!;
    const posOcupada = delTres.posiciones.find((p) => p.persona_id)!;
    expect(posOcupada).toBeTruthy();

    const { error: vaciarErr } = await guardar(posOcupada.id, null);
    expect(vaciarErr).toBeNull();

    const { data: personasRestantes } = await client
      .from("personas")
      .select("id")
      .eq("id", posOcupada.persona_id!);
    expect(personasRestantes).toEqual([]);

    const { data, error } = await client.rpc("ajustar_nichos_zona", {
      p_zona_id: zona,
      p_objetivo: 1,
    });

    expect(error).toBeNull();
    expect(data).toMatchObject({ antes: 3, despues: 1, creados: 0, borrados: 2, bloqueado_en: null });

    const restantes = await unidadesDeLaZona();
    expect(restantes).toHaveLength(1);
    expect(restantes[0].numero).toBe(1);
    expect(restantes[0].posiciones).toHaveLength(4);
  });

  it("I-13 · no borra una unidad con posiciones ocupadas (R0001)", async () => {
    const [unidad] = await unidadesDeLaZona();
    const { error: ocuparErr } = await guardar(unidad.posiciones[0].id, "Ocupante QA");
    expect(ocuparErr).toBeNull();

    const { error } = await client.rpc("eliminar_unidad_si_libre", {
      p_unidad_id: unidad.id,
    });

    expect(error?.code).toBe("R0001");
    expect(await unidadesDeLaZona()).toHaveLength(1);
  });

  it("I-14 · borra la unidad entera cuando todas sus posiciones están libres", async () => {
    const [unidad] = await unidadesDeLaZona();
    for (const posicion of unidad.posiciones.filter((p) => p.persona_id)) {
      const { error: vaciarErr } = await guardar(posicion.id, null);
      expect(vaciarErr).toBeNull();
    }

    const { data, error } = await client.rpc("eliminar_unidad_si_libre", {
      p_unidad_id: unidad.id,
    });

    expect(error).toBeNull();
    expect(data).toEqual({ eliminada: true, posiciones: 4 });
    expect(await unidadesDeLaZona()).toHaveLength(0);
  });

  it("I-15 · guardar_posicion avisa si otro usuario guardó antes (updated_at)", async () => {
    const unidad = await crearNicho(zona, 1);
    const id = unidad.posiciones[0].id;

    const { data: leida, error: leerErr } = await client
      .from("posiciones")
      .select("updated_at")
      .eq("id", id)
      .single();
    expect(leerErr).toBeNull();
    const marca = (leida as { updated_at: string }).updated_at;

    // 1) Guarda alguien con la marca correcta: OK y la marca cambia.
    const { data: primero, error: errPrimero } = await guardar(
      id,
      "Primera Persona",
      null,
      null,
      marca
    );
    expect(errPrimero).toBeNull();
    expect(primero).toMatchObject({ estado: "ok", nombre: "Primera Persona" });
    expect((primero as { updated_at: string }).updated_at).not.toBe(marca);

    // 2) El que tenía la marca vieja reintenta: CONFLICTO, sin sobrescribir.
    const { data: segundo, error: errSegundo } = await guardar(
      id,
      "Segunda Persona",
      null,
      null,
      marca
    );
    expect(errSegundo).toBeNull();
    expect(segundo).toMatchObject({ estado: "conflicto", nombre: "Primera Persona" });

    // Y en la BD sigue estando lo del primero.
    const { data: actual } = await client
      .from("posiciones")
      .select("personas(nombre)")
      .eq("id", id)
      .single();
    expect(actual).toEqual({ personas: { nombre: "Primera Persona" } });
  });

  it("I-16 · guardar_posicion informa si la posición ya no existe", async () => {
    const { data, error } = await guardar(
      "00000000-0000-4000-8000-000000000000",
      "Nadie"
    );

    expect(error).toBeNull();
    expect(data).toEqual({ estado: "no_encontrada" });
  });

  it("I-17 · una ZONA con posiciones ocupadas sí se puede borrar en cascada", async () => {
    const unidades = await unidadesDeLaZona();
    const unidad = unidades[0];
    const { data: pos } = await client
      .from("posiciones")
      .select("persona_id")
      .eq("unidad_id", unidad.id)
      .not("persona_id", "is", null)
      .limit(1)
      .single();
    const personaId = (pos as { persona_id: string }).persona_id;

    const { error } = await client.from("zonas").delete().eq("id", zona);
    expect(error).toBeNull();

    const { data: restantes } = await client.from("unidades").select("id").eq("zona_id", zona);
    expect(restantes).toEqual([]);

    const { data: personas } = await client.from("personas").select("id").eq("id", personaId);
    expect(personas).toEqual([]);

    zona = "";
  });

  it("I-18 · el rol anónimo no puede ejecutar las RPC", async () => {
    const { error } = await anon.rpc("ajustar_nichos_zona", {
      p_zona_id: "00000000-0000-4000-8000-000000000000",
      p_objetivo: 1,
    });

    expect(error).not.toBeNull();
    expect(error?.code).toBe("42501");
  });

  it("I-19 · crear_unidades asigna la zona NOZONA a los columbarios sin zona", async () => {
    const { data: zonaNozona, error: zonaError } = await client
      .from("zonas")
      .select("id")
      .eq("nombre", "NOZONA")
      .single();
    expect(zonaError).toBeNull();

    const { data, error } = await client.rpc("crear_unidades", {
      p_zona_id: null,
      p_tipo: "columbario",
      p_numeros: [999],
    });

    expect(error).toBeNull();
    const unidad = (
      data as Array<{ id: string; zona_id: string; tipo: string; numero: number }>
    )[0];
    expect(unidad.zona_id).toBe((zonaNozona as { id: string }).id);
    expect(unidad.tipo).toBe("columbario");

    await client.from("unidades").delete().eq("id", unidad.id);
  });
});
