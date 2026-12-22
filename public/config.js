// Configuración inyectada en tiempo de ejecución.
//
// En local este fichero NO se toca: manda `.env` (ver src/lib/config.ts).
// En Docker el entrypoint lo sobrescribe al arrancar con las variables del
// contenedor, de modo que la misma imagen sirve a cualquier municipio sin
// recompilar.
//
// No poner aquí ningún secreto: esto se sirve público en el navegador y solo
// debe contener la clave pública `anon`.
window.__CONFIG__ = window.__CONFIG__ || {}
