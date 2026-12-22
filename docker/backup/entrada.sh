#!/bin/sh
# Pone en marcha el cron de copias de seguridad.
#
# Peculiaridad: busybox `crond` NO hereda el entorno del contenedor (verificado
# empíricamente: un -e no llega al job). Por eso se vuelcan las variables a
# /run/backup.env y se genera un wrapper que las carga antes de llamar a
# /respaldar.sh. Si crond heredase el env, esto sería innecesario.
set -eu

CRON_EXPR="${BACKUP_CRON:-0 3 * * *}"

# ── Entorno que necesita respaldar.sh ────────────────────────────────────────
export PGHOST="${POSTGRES_HOST:-db}"
export PGPORT="${POSTGRES_PORT:-5432}"
export PGDATABASE="${POSTGRES_DB:-postgres}"
export PGUSER="${POSTGRES_USER:-supabase_admin}"
export PGPASSWORD="${POSTGRES_PASSWORD:?Falta POSTGRES_PASSWORD en .env}"
export BACKUP_DIR="${BACKUP_DIR:-/backups}"
export RETENTION_DAYS="${RETENTION_DAYS:-30}"

umask 077
printenv | grep -E '^(PGPASSWORD|PGHOST|PGPORT|PGDATABASE|PGUSER|BACKUP_DIR|RETENTION_DAYS)=' \
	>/run/backup.env || true

# Si un valor trae espacios, comillas o `$`, al hacer `source` el wrapper se
# rompería (o peor: interpretaría código). Se comprueba aquí para que falle
# ruidosamente en el arranque y no descubrirlo un día sin respaldos.
# El `=` hace falta en la clase: las contraseñas son base64 y llevan relleno.
while IFS= read -r linea; do
	[ -z "$linea" ] && continue
	if ! printf '%s\n' "$linea" | grep -Eq '^[A-Za-z_][A-Za-z0-9_]*=[A-Za-z0-9+/_.:@=-]*$'; then
		nombre=${linea%%=*}
		echo "ERROR: el valor de ${nombre} en .env contiene espacios, comillas" >&2
		echo "       u otros caracteres que impiden hacer el respaldo." >&2
		echo "       Cambia ese valor por uno sin caracteres especiales." >&2
		exit 1
	fi
done </run/backup.env

# ── Wrapper con el entorno ya cargado ────────────────────────────────────────
cat >/run/respaldar-auto.sh <<'AUTO'
#!/bin/sh
set -eu
set -a
. /run/backup.env
set +a
exec /respaldar.sh
AUTO
chmod 700 /run/respaldar-auto.sh

# ── Cron ─────────────────────────────────────────────────────────────────────
mkdir -p /etc/crontabs
printf '%s /run/respaldar-auto.sh >> /var/log/respaldos.log 2>&1\n' "$CRON_EXPR" \
	>/etc/crontabs/root
chmod 600 /etc/crontabs/root

echo "Cron de respaldos: ${CRON_EXPR}  (retencion: ${RETENTION_DAYS} dias)"

# ── Un respaldo inmediato ────────────────────────────────────────────────────
# Para que nunca haya un despliegue sin ni un solo respaldo, aunque el cron
# todavía no haya llegado a su primera ejecución.
echo "Respaldo inicial..."
if /run/respaldar-auto.sh; then
	echo "Respaldo inicial correcto."
else
	echo "AVISO: el respaldo inicial ha fallado; se reintentara por cron." >&2
fi

exec crond -f -l 8
