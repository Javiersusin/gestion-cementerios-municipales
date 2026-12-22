# Gestión de Columbarios y Nichos — Ayuntamiento

Aplicación municipal para gestionar columbarios y nichos del cementerio.
Frontend: React 19 + Vite + Tailwind CSS v4. Backend: Supabase (Postgres + Auth + RLS).

## Seguridad y confidencialidad (leer primero)

- El frontend usa **únicamente la clave pública `anon`** (`VITE_SUPABASE_ANON_KEY`) y la URL del proyecto (`VITE_SUPABASE_URL`).
- La **`service_role` jamás** se incluye en el frontend, en el repositorio ni en el bundle. Solo vive como variable de entorno en el servidor / Edge Functions si algún día hace falta.
- **RLS activado en todas las tablas** (`zonas`, `unidades`, `personas`, `posiciones`) con políticas explícitas:
  - `SELECT`: solo usuarios autenticados (`to authenticated`). Nada para `anon`.
  - `INSERT / UPDATE / DELETE`: solo usuarios autenticados.
- Todos los usuarios son personal del ayuntamiento dado de alta manualmente: no existe registro público ni roles diferenciados (todos tienen permisos completos).
- `.env*` está en `.gitignore`. Antes de cada commit verifica que no haya claves hardcodeadas.

## Despliegue (recomendado)

Para poner la app en marcha en una máquina con Docker — **sin cuenta en la
nube y sin instalar nada más**:

```powershell
.\arrancar.ps1
```

Levanta la aplicación y su base de datos en un solo comando y abre
<http://localhost:8080>.

**Si nunca has programado**, sigue la guía completa de
[`README-DESPLIEGUE.md`](README-DESPLIEGUE.md): explica desde cero cómo
instalar Docker, descargar el proyecto, arrancarlo, entrar, hacer copias de
seguridad y qué hacer si algo falla.

Las secciones siguientes describen el flujo de **desarrollo** contra un proyecto
de Supabase en la nube.

## Puesta en marcha (Supabase en la nube)

1. Crea un proyecto en [Supabase](https://supabase.com).
2. Aplica la migración inicial: pega el contenido de `supabase/migrations/0001_init.sql` en el **SQL Editor** del dashboard (o usa `supabase db push` si tienes la CLI).
3. Copia `.env.example` como `.env` y rellénalo con los valores de *Project Settings → API* (URL + clave `anon`).
4. Configura Auth (ver siguiente sección).
5. `npm install` y `npm run dev`.

## Configuración de Supabase Auth

En el dashboard:

- **Authentication → Providers → Email**: activado.
- **Desactiva "Enable Sign Up" (auto-registro)**: solo el administrador puede dar de alta usuarios.
- Opcionalmente, ajusta políticas de contraseñas en *Authentication → Policies*.

## Alta de nuevos usuarios (gestor del ayuntamiento)

Esta app la usa únicamente el ayuntamiento: cada cuenta se crea a mano en Supabase y **todos los usuarios tienen permisos completos** de lectura y escritura.

1. Dashboard → **Authentication → Users → Add user → Create new user**: introduce el email corporativo y una contraseña temporal (marca "Auto confirm user").
2. Comunica a la persona su contraseña temporal.
3. Baja de un usuario: elimínalo en *Authentication → Users* — pierde el acceso inmediatamente (RLS bloquea todo lo que no esté autenticado).

## Estructura

```
supabase/migrations/0001_init.sql   # Tablas, enums, índices, RLS y políticas
supabase/migrations/0005_esquema_normalizado.sql # Modelo normalizado (zonas/unidades/personas/posiciones)
supabase/migrations/0006_zona_obligatoria_nozona.sql # Zona obligatoria, NOZONA y nombre de zona único
src/lib/supabase.ts                 # Cliente único (clave anon vía variables de entorno)
src/services/cementerio.ts          # Capa de datos (zonas/unidades/posiciones) — los componentes no tocan supabase-js
src/hooks/useAuth.tsx               # Sesión + rol (admin/consulta)
.env.example                        # Plantilla de variables de entorno públicas
```

Modelo de datos (migraciones `0005_esquema_normalizado.sql` y `0006_zona_obligatoria_nozona.sql`):
- `zonas`: nombre único editable + color. Todas las unidades sin zona se asignan a la zona especial `NOZONA`.
- `unidades`: cada nicho o columbario (tipo, número, zona y etiqueta propios). `tipo` distingue las dos subclases (nicho / columbario); `(zona_id, tipo, numero)` es único y toda unidad tiene zona obligatoria.
- `personas`: datos de cada persona inhumada (nombre, fecha, notas).
- `posiciones`: las posiciones de cada unidad (4 base + `centro` opcional; como máximo 5 gracias al enum y a `UNIQUE(unidad_id, posicion)`). Cada posición apunta opcionalmente a una persona (`persona_id`), de modo que los datos no se duplican entre posiciones.

La exportación CSV/PDF se genera en el navegador a partir de datos ya cargados mediante consultas autenticadas.
