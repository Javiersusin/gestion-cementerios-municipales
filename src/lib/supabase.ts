import { createClient } from "@supabase/supabase-js";
import { CONFIG } from "./config";

// La URL y la clave salen de src/lib/config.ts, que mira PRIMERO
// window.__CONFIG__ (inyectado por el contenedor en /config.js) y después
// import.meta.env (desarrollo local con .env). Así la misma imagen de Docker
// sirve a cualquier municipio sin recompilar.
const supabaseUrl = CONFIG.supabaseUrl;
const supabaseAnonKey = CONFIG.supabaseAnonKey;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Faltan la URL de Supabase y la clave pública anon. " +
      "En desarrollo: copia .env.example como .env y rellénalas. " +
      "En Docker: las inyecta el contenedor en /config.js (ver src/lib/config.ts)."
  );
}

// Cliente único de la app. Solo usa la clave pública "anon":
// toda la autorización real se aplica en el servidor mediante RLS.
export const supabase = createClient(supabaseUrl, supabaseAnonKey);
