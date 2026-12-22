/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;

  // Nombre del municipio propietario del despliegue. Opcional: si no existe
  // se usa el valor por defecto de src/App.tsx.
  readonly VITE_MUNICIPIO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
