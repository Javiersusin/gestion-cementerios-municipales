#!/bin/sh
# Entry point del contenedor de la app.
#
# Escribe /config.js con la configuración del contenedor y arranca nginx.
# Ese fichero es lo que lee src/lib/config.ts en tiempo de ejecución: por eso
# la misma imagen sirve a cualquier municipio sin recompilar (Vite inlinea
# import.meta.env.VITE_* en el build, así que ahí no se puede configurar nada).
set -eu

# Escapa para que el valor pueda ir dentro de un literal de JS entre comillas.
escapar() {
	printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

if [ -z "${SUPABASE_PUBLIC_URL:-}" ] || [ -z "${ANON_KEY:-}" ]; then
	echo "FALTAN SUPABASE_PUBLIC_URL / ANON_KEY en el entorno del contenedor." >&2
	echo "Deben venir de .env (arrancar.ps1 los genera en el primer arranque)." >&2
	exit 1
fi

cat > /usr/share/nginx/html/config.js <<EOF
// Generado en el arranque del contenedor. No editar a mano.
window.__CONFIG__ = {
  supabaseUrl: "$(escapar "$SUPABASE_PUBLIC_URL")",
  supabaseAnonKey: "$(escapar "$ANON_KEY")",
  municipio: "$(escapar "${MUNICIPIO:-}")"
};
EOF

echo "config.js escrito apuntando a ${SUPABASE_PUBLIC_URL}"

exec nginx -g 'daemon off;'
