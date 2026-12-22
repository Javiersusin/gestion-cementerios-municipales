// Configuración de la app.
//
// Dos fuentes, por este orden:
//
//   1. `window.__CONFIG__` — lo escribe el entrypoint del contenedor en
//      `/config.js` al arrancar. Vite inlinea `import.meta.env.VITE_*` dentro
//      del JS **en el momento del build**, así que sin esto cada municipio
//      exigiría recompilar la imagen. Con esto, UNA sola imagen sirve a
//      cualquier ayuntamiento: solo cambian las variables del contenedor.
//
//   2. `import.meta.env.VITE_*` — para desarrollo local con `npm run dev`,
//      leyendo `.env` igual que siempre.
//
// Si ninguna de las dos aporta un valor, `src/lib/supabase.ts` lanza el error.

export interface ConfigApp {
  /** URL base de Supabase: el navegador llega hasta ella vía el proxy. */
  supabaseUrl: string;
  /** Clave pública `anon`. Jamás la `service_role`. */
  supabaseAnonKey: string;
  /** Nombre del municipio que aparece en la cabecera. */
  municipio: string;
}

declare global {
  interface Window {
    __CONFIG__?: Partial<ConfigApp>;
  }
}

// En Node (tests) `window` no existe: se queda en {} y manda .env.
const runtime: Partial<ConfigApp> =
  (typeof window !== "undefined" && window.__CONFIG__) || {};

function valor(enRuntime: string | undefined, enEnv: string | undefined): string {
  return (enRuntime ?? enEnv ?? "").trim();
}

export const CONFIG: ConfigApp = {
  supabaseUrl: valor(runtime.supabaseUrl, import.meta.env.VITE_SUPABASE_URL),
  supabaseAnonKey: valor(runtime.supabaseAnonKey, import.meta.env.VITE_SUPABASE_ANON_KEY),
  municipio: valor(runtime.municipio, import.meta.env.VITE_MUNICIPIO),
};
