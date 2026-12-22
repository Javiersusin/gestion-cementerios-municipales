#!/bin/sh
# Inicializa la base de datos del despliegue. Es idempotente: si ya se corrió,
# no vuelve a crear nada ni duplica el usuario administrador.
#
# 1. Espera a Postgres y a GoTrue.
# 2. Aplica supabase/migrations/*.sql que aún no estén aplicadas.
# 3. Da de alta el usuario administrador si no existe.
set -eu

PGHOST="${POSTGRES_HOST:-db}"
PGPORT="${POSTGRES_PORT:-5432}"
PGDB="${POSTGRES_DB:-postgres}"
PGUSER="${POSTGRES_USER:-supabase_admin}"
PGPASSWORD="${POSTGRES_PASSWORD:?Falta POSTGRES_PASSWORD en .env}"

export PGPASSWORD

MIGRACIONES="${MIGRACIONES_DIR:-/migraciones}"
AUTH_URL="${AUTH_URL:-http://auth:9999}"

log() { printf '\n=== %s\n' "$*"; }
fal() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

# ── 1. Esperar a los servicios ───────────────────────────────────────────────
log "Esperando a Postgres en ${PGHOST}:${PGPORT}"
i=0
until pg_isready -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDB" -q 2>/dev/null; do
	i=$((i + 1))
	[ "$i" -ge 60 ] && fal "Postgres no respondió en 120 s"
	sleep 2
done
echo "Postgres listo."

log "Esperando a GoTrue en ${AUTH_URL}"
i=0
until curl -sf -o /dev/null "${AUTH_URL}/health"; do
	i=$((i + 1))
	[ "$i" -ge 60 ] && fal "GoTrue no respondió en 120 s"
	sleep 2
done
echo "GoTrue listo."

# ── 2. Migraciones ───────────────────────────────────────────────────────────
# Se registran en un esquema propio que NO se expone por la API REST, para que
# se pueda re-ejecutar este script sin volver a aplicar lo ya aplicado.
log "Aplicando migraciones desde ${MIGRACIONES}"

psql_cmd() {
	psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 --no-psqlrc -tAc "$1"
}

psql_cmd "create schema if not exists interno;" >/dev/null
psql_cmd "create table if not exists interno.migraciones_aplicadas (fichero text primary key, aplicada timestamptz not null default now());" >/dev/null

aplicadas=0
omitidas=0

for fichero in "$MIGRACIONES"/*.sql; do
	[ -e "$fichero" ] || continue
	nombre=$(basename "$fichero")

	# OJO: no usar psql -f dentro de un bucle con ON_ERROR_STOP y transacción
	# implícita: cada fichero se aplica entero o no se aplica.
	if [ "$(psql_cmd "select count(*) from interno.migraciones_aplicadas where fichero = '${nombre}';")" != "0" ]; then
		omitidas=$((omitidas + 1))
		continue
	fi

	echo "  -> ${nombre}"
	if psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDB" \
		-v ON_ERROR_STOP=1 --no-psqlrc -1 -f "$fichero" >/dev/null; then
		psql_cmd "insert into interno.migraciones_aplicadas (fichero) values ('${nombre}');" >/dev/null
		aplicadas=$((aplicadas + 1))
	else
		fal "Falló la migración ${nombre}"
	fi
done

echo "Migraciones: ${aplicadas} aplicadas, ${omitidas} ya estaban."

# PostgREST guarda el esquema (tablas y funciones) en memoria y solo lo vuelve
# a leer al arrancar. Sin este aviso, una migración que añada una RPC nueva
# (p. ej. 0004_atomicidad_concurrencia.sql) no sería visible para la API hasta
# reiniciar `rest`, y `docker compose run --rm init` no lo reinicia. Si
# PostgREST todavía no está en marcha la notificación se pierde sin más: al
# arrancar, carga el esquema entero. `db-channel` (por defecto `pgrst`) está
# activo, así que basta un NOTIFY.
if [ "$aplicadas" -gt 0 ]; then
	log "Avisando a PostgREST para que recargue el esquema"
	psql_cmd "notify pgrst, 'reload schema';" >/dev/null
fi

# ── 3. Endurecimiento (idempotente) ──────────────────────────────────────────
# 0003 revoca a `anon` todo privilegio sobre las tablas de datos. Ese revoke
# NO sobrevive a una restauración: pg_dump recrea las tablas y los privilegios
# por defecto del rol que las crea vuelven a concedérselos a `anon`. RLS
# sigue bloqueando (anon ve 0 filas), pero se pierde la defensa en profundidad
# que pide 0003. Reafirmarlo aquí lo arregla en cada arranque y también tras
# `docker compose run --rm init`, que es el paso final de una restauración.
# Ver README-DESPLIEGUE.md.
log "Endurecimiento (revoke a anon)"
psql_cmd "revoke all on table public.zonas from anon;" >/dev/null
psql_cmd "revoke all on table public.unidades from anon;" >/dev/null
psql_cmd "revoke all on table public.personas from anon;" >/dev/null
psql_cmd "revoke all on table public.posiciones from anon;" >/dev/null
psql_cmd "revoke all on all functions in schema public from anon;" >/dev/null
echo "  -> anon sin privilegios sobre zonas/unidades/personas/posiciones."

# ── 4. Usuario administrador ─────────────────────────────────────────────────
# No hay registro público en la app (diseño así: el ayuntamiento da de alta a
# sus empleados a mano), así que SIN este usuario nadie podría entrar.
log "Usuario administrador"

ADMIN_EMAIL="${ADMIN_EMAIL:-}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"

if [ -z "$ADMIN_EMAIL" ] || [ -z "$ADMIN_PASSWORD" ]; then
	echo "AVISO: ADMIN_EMAIL / ADMIN_PASSWORD no definidos; se omite el alta."
	echo "       Editar .env y volver a lanzar: docker compose run --rm init"
	exit 0
fi

claves="${SERVICE_ROLE_KEY:?Falta SERVICE_ROLE_KEY en .env}"

status=$(curl -s -o /tmp/respuesta -w "%{http_code}" \
	-X POST "${AUTH_URL}/admin/users" \
	-H "Authorization: Bearer ${claves}" \
	-H "apikey: ${claves}" \
	-H "Content-Type: application/json" \
	-d "{\"email\":\"${ADMIN_EMAIL}\",\"password\":\"${ADMIN_PASSWORD}\",\"email_confirm\":true}")

case "$status" in
200 | 201)
	echo "  -> Creado: ${ADMIN_EMAIL}"
	;;
422)
	echo "  -> Ya existía: ${ADMIN_EMAIL} (no se toca su contraseña)"
	;;
*)
	echo "Respuesta de GoTrue (${status}):" >&2
	cat /tmp/respuesta >&2
	echo >&2
	fal "No se pudo crear el usuario administrador"
	;;
esac

log "Listo"
echo "Base de datos inicializada."
