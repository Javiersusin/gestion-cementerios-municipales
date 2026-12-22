// Cliente Supabase falso y "encadenable" para las pruebas unitarias.
// No imita PostgREST: solo registra la consulta que construye el servicio
// y devuelve la respuesta que indique cada test.

type Operation = "select" | "insert" | "update" | "delete";

export interface FakeCall {
  table: string;
  operation: Operation;
  payload?: unknown;
  filters: Array<{ operator: "eq" | "is" | "in"; column: string; value: unknown }>;
  orders: string[];
  range: [number, number] | null;
  single: boolean;
}

interface FakeResult {
  data: unknown;
  error: { message: string; code?: string } | null;
}

class FakeQuery implements PromiseLike<FakeResult> {
  private call: FakeCall;

  constructor(
    table: string,
    private readonly respond: (call: FakeCall) => FakeResult
  ) {
    this.call = { table, operation: "select", filters: [], orders: [], range: null, single: false };
  }

  select(_columns?: string): this {
    return this;
  }

  insert(payload: unknown): this {
    this.call.operation = "insert";
    this.call.payload = payload;
    return this;
  }

  update(payload: unknown): this {
    this.call.operation = "update";
    this.call.payload = payload;
    return this;
  }

  delete(): this {
    this.call.operation = "delete";
    return this;
  }

  eq(column: string, value: unknown): this {
    this.call.filters.push({ operator: "eq", column, value });
    return this;
  }

  is(column: string, value: null): this {
    this.call.filters.push({ operator: "is", column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.call.filters.push({ operator: "in", column, value: values });
    return this;
  }

  order(column: string): this {
    this.call.orders.push(column);
    return this;
  }

  range(from: number, to: number): this {
    this.call.range = [from, to];
    return this;
  }

  single(): this {
    this.call.single = true;
    return this;
  }

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    try {
      return Promise.resolve(this.respond({ ...this.call })).then(onfulfilled, onrejected);
    } catch (error) {
      return Promise.reject(error).then(onfulfilled, onrejected);
    }
  }
}

/** Llamada a una RPC (`supabase.rpc`), registrada igual que las de tabla. */
export interface FakeRpcCall {
  fn: string;
  args: Record<string, unknown>;
}

class FakeRpc implements PromiseLike<FakeResult> {
  constructor(
    private readonly call: FakeRpcCall,
    private readonly respond: (call: FakeRpcCall) => FakeResult
  ) {}

  then<TResult1 = FakeResult, TResult2 = never>(
    onfulfilled?: ((value: FakeResult) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    try {
      return Promise.resolve(this.respond(this.call)).then(onfulfilled, onrejected);
    } catch (error) {
      return Promise.reject(error).then(onfulfilled, onrejected);
    }
  }
}

export interface FakeSupabase {
  client: {
    from: (table: string) => FakeQuery;
    rpc: (fn: string, args?: Record<string, unknown>) => FakeRpc;
  };
  calls: FakeCall[];
  rpcCalls: FakeRpcCall[];
  respondWith: (responder: (call: FakeCall) => FakeResult) => void;
  respondRpcWith: (responder: (call: FakeRpcCall) => FakeResult) => void;
  reset: () => void;
}

export function createFakeSupabase(): FakeSupabase {
  const calls: FakeCall[] = [];
  const rpcCalls: FakeRpcCall[] = [];
  let responder: (call: FakeCall) => FakeResult = () => ({ data: [], error: null });
  let rpcResponder: (call: FakeRpcCall) => FakeResult = () => ({ data: null, error: null });

  return {
    client: {
      from(table: string) {
        return new FakeQuery(table, (call) => {
          calls.push(call);
          return responder(call);
        });
      },
      rpc(fn: string, args: Record<string, unknown> = {}) {
        return new FakeRpc({ fn, args }, (call) => {
          rpcCalls.push(call);
          return rpcResponder(call);
        });
      },
    },
    calls,
    rpcCalls,
    respondWith(next) {
      responder = next;
    },
    respondRpcWith(next) {
      rpcResponder = next;
    },
    reset() {
      calls.length = 0;
      rpcCalls.length = 0;
      responder = () => ({ data: [], error: null });
      rpcResponder = () => ({ data: null, error: null });
    },
  };
}

export interface PersonaFixture {
  nombre: string;
  fecha: string | null;
  notas: string | null;
}

/** Posiciones base de una unidad (4 filas) con una persona opcional. */
export function posicionRows(input: {
  unidadId: string;
  idPrefix?: string;
  persona?: PersonaFixture | null;
  updatedAt?: string;
}) {
  const prefix = input.idPrefix ?? "pos";
  const updatedAt = input.updatedAt ?? "2024-01-01T10:00:00.000000+00:00";
  return (["abajo_izda", "abajo_dcha", "arriba_izda", "arriba_dcha"] as const).map(
    (posicion, index) => ({
      id: `${prefix}-${index}`,
      unidad_id: input.unidadId,
      posicion,
      updated_at: updatedAt,
      personas: posicion === "arriba_izda" ? (input.persona ?? null) : null,
    })
  );
}

/** Fila de unidad tal y como la devuelve PostgREST con posiciones anidadas. */
export function unidadRow(input: {
  id?: string;
  zonaId: string | null;
  numero: number;
  tipo?: "nicho" | "columbario";
  etiqueta?: string;
  persona?: PersonaFixture | null;
  idPrefix?: string;
}) {
  const tipo = input.tipo ?? "nicho";
  const id = input.id ?? `${input.idPrefix ?? "unidad"}-${tipo}-${input.numero}`;
  return {
    id,
    zona_id: input.zonaId,
    numero: input.numero,
    tipo,
    etiqueta: input.etiqueta ?? "",
    posiciones: posicionRows({
      unidadId: id,
      idPrefix: input.idPrefix ?? "row",
      persona: input.persona,
    }),
  };
}
