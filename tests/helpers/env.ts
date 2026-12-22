// Configuración de las pruebas de integración.
//
// SEGURIDAD: estas pruebas SOLO pueden apuntar a un Supabase local.
// El guard de abajo aborta si la URL no es localhost/127.0.0.1/::1,
// de modo que es imposible lanzarlas por error contra producción.

const LOCAL_URL = "http://127.0.0.1:54321";

// Clave anónima pública que usa `supabase start` en local por defecto.
// No es un secreto: solo existe en el stack local. Si tu CLI genera otras
// claves, exporta SUPABASE_TEST_ANON_KEY (ver tests/README.md).
const LOCAL_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0";

export const testUrl = process.env.SUPABASE_TEST_URL ?? LOCAL_URL;
export const testAnonKey = process.env.SUPABASE_TEST_ANON_KEY ?? LOCAL_ANON_KEY;

function isLocalHostname(hostname: string): boolean {
  return hostname === "127.0.0.1" || hostname === "localhost" || hostname === "[::1]";
}

let parsed: URL;
try {
  parsed = new URL(testUrl);
} catch {
  throw new Error(`[SEGURIDAD] SUPABASE_TEST_URL no es una URL válida: ${testUrl}`);
}

if (!isLocalHostname(parsed.hostname)) {
  throw new Error(
    `[SEGURIDAD] Las pruebas de integración solo se permiten contra Supabase local.\n` +
      `URL recibida: ${testUrl}\n` +
      `No las ejecutes nunca contra el proyecto de producción.`
  );
}
