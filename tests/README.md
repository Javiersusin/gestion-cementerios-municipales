# Pruebas

Tres grupos independientes, todos ejecutables con el mismo runner (Vitest 5):

| Carpeta             | Tipo        | Qué comprueba                                                | Necesita Supabase local |
| ------------------- | ----------- | ------------------------------------------------------------ | ----------------------- |
| `tests/unit`        | Unitarias   | Mapeo, agrupación y payloads de `services/cementerio.ts` y utilidades | No                      |
| `tests/integration` | Integración | API real (PostgREST/GoTrue), RLS, constraints y cascadas     | Sí                      |
| `tests/acceptance`  | Aceptación  | Flujos de interfaz del panel con la capa de datos simulada   | No                      |

## Requisitos

- Node 22+ y pnpm (el repo usa `corepack`).
- Docker en marcha.
- Supabase CLI (`supabase --version`).

```bash
corepack pnpm install
```

## Supabase local (solo pruebas)

`supabase/config.toml` ya está preparado para un stack ligero: Studio, Storage,
Realtime e Inbucket desactivados. El registro de usuarios está activado **solo
en local** para que las pruebas puedan crear su propio usuario; en producción
debe seguir desactivado.

```bash
supabase start        # arranca Postgres + Auth + REST en 127.0.0.1:54321
supabase db reset     # aplica migraciones y carga supabase/seed.sql
```

`supabase/seed.sql` solo contiene datos ficticios (una zona demo y un
columbario). Se recarga en cada `db reset`.

Para parar el stack:

```bash
supabase stop
```

## Ejecutar

```bash
pnpm test:unit          # rápidas, sin red
pnpm test:acceptance    # jsdom + Testing Library
pnpm test:integration   # requiere `supabase start` + `db reset`
pnpm test               # los tres grupos
pnpm test:coverage      # cobertura en tests/coverage/index.html
```

La integración usa por defecto la URL y la clave anónima públicas del stack
local. Si tu CLI genera otras claves:

```bash
# PowerShell
$env:SUPABASE_TEST_URL="http://127.0.0.1:54321"
$env:SUPABASE_TEST_ANON_KEY="<anon key de `supabase status`>"
```

## Seguridad

- `tests/helpers/env.ts` **aborta** si la URL no es `localhost`, `127.0.0.1`
  o `::1`. Es imposible apuntar estas pruebas a producción por error.
- No se guardan secretos: la clave usada es la anónima del entorno local.
- La integración crea una zona con nombre único y la borra al terminar
  (incluida la cascada de sus posiciones). El usuario de Auth creado se
  elimina con el siguiente `supabase db reset`.
- No se modifican migraciones, políticas RLS ni datos reales.

## Qué queda fuera (y por qué)

- **RLS como matriz completa**: aquí se comprueba el caso principal (anónimo
  sin acceso, autenticado con CRUD). Una matriz exhaustiva por operación y rol
  requiere pgTAP; se puede añadir más adelante.
- **Navegador real / E2E**: la aceptación usa jsdom y un servicio simulado.
  Playwright contra el stack local sería el siguiente paso si se quiere probar
  también el backend desde el navegador.
- **Cobertura de componentes**: `test:coverage` mide lo que ejercitan estos
  tests; no hay umbral que bloquee la ejecución.

## Añadir una prueba

- Unitaria: `tests/unit/*.test.ts` con `// @vitest-environment node`.
- Integración: `tests/integration/*.test.ts` con el mismo docblock; usa
  `testUrl`/`testAnonKey` de `tests/helpers/env.ts`.
- Aceptación: `tests/acceptance/*.test.tsx`; simula
  `@/services/cementerio` con `vi.mock` y usa los fixtures de
  `tests/helpers/fixtures.ts`.
