#!/bin/sh
# Vuelca la base de datos a /backups y poda los respaldos fuera de retención.
#
# Usa las variables estándar de libpq (PGHOST, PGPORT, PGDATABASE, PGUSER,
# PGPASSWORD), que le pasa /entrada.sh. Pensado para correr tanto desde cron
# como a mano (`docker compose run --rm --entrypoint /respaldar.sh backup`).
set -eu

DESTINO="${BACKUP_DIR:-/backups}"
RETEN="${RETENTION_DAYS:-30}"

PGHOST="${PGHOST:-db}"
PGPORT="${PGPORT:-5432}"
PGDATABASE="${PGDATABASE:-postgres}"
PGUSER="${PGUSER:-supabase_admin}"

export PGHOST PGPORT PGDATABASE PGUSER PGPASSWORD

# PGPASSWORD lo exporta /entrada.sh cuando corre por cron. A mano
# (`docker compose run --rm --entrypoint /respaldar.sh backup`) ese paso no
# existe, así que se acepta también POSTGRES_PASSWORD, que compose sí inyecta.
PGPASSWORD="${PGPASSWORD:-${POSTGRES_PASSWORD:-}}"

if [ -z "${PGPASSWORD:-}" ]; then
	echo "ERROR: falta PGPASSWORD (tiene que venir de .env)" >&2
	exit 1
fi

mkdir -p "$DESTINO"
# El volcado contiene datos personales de los fallecidos: 600 aunque se lance
# a mano. `entrada.sh` ya fija el umask para cron, pero no llega aquí.
umask 077

# Espera a que la BD acepte conexiones: al arrancar el stack puede que aún
# esté haciendo initdb.
i=0
until pg_isready -q 2>/dev/null; do
	i=$((i + 1))
	if [ "$i" -ge 60 ]; then
		echo "ERROR: Postgres no respondió en 120 s; no se hizo el respaldo" >&2
		exit 1
	fi
	sleep 2
done

fecha=$(date -u +%Y%m%dT%H%M%SZ)
# .tmp + mv: si el volcado se corta a mitad no se queda un fichero a medias
# que parezca válido al restaurar.
final="$DESTINO/postgres-$fecha.sql.gz"
temporal="$final.tmp"

# SIN --no-owner/--no-privileges: el respaldo se restaura en ESTA misma
# instancia (o en otra montada igual, con roles.sql y la misma imagen), y
# esos dos flags destruyen justo lo que hace falta: el owner de `auth` y los
# GRANT de `authenticated` sobre zonas/unidades/personas/posiciones. Restaurado así, GoTrue arranca
# con "permission denied for schema auth" y la app no puede leer ni escribir.
# (Verificado: la primera versión los llevaba y la restauración rompió el
# stack entero.)
if ! pg_dump --clean --if-exists | gzip >"$temporal"; then
	rm -f "$temporal"
	echo "ERROR: falló pg_dump" >&2
	exit 1
fi

mv "$temporal" "$final"

# Podar fuera de retención (días).
find "$DESTINO" -name 'postgres-*.sql.gz' -mtime "+$RETEN" -exec rm -f {} \;

tamano=$(du -h "$final" | cut -f1)
total=$(find "$DESTINO" -name 'postgres-*.sql.gz' | wc -l | tr -d ' ')

echo "[$(date -u '+%Y-%m-%d %H:%M:%S')] respaldo OK: $final ($tamano). En total: $total fichero(s)."
