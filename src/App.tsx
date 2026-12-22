import { useState } from "react";
import LoginPage from "./components/LoginPage";
import Dashboard from "./components/Dashboard";
import { AuthProvider, useAuth } from "./hooks/useAuth";
import { CONFIG } from "./lib/config";

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  );
}

// Nombre por defecto del municipio. Sale de src/lib/config.ts, que mira
// primero window.__CONFIG__ (lo inyecta el contenedor de Docker en /config.js)
// y después VITE_MUNICIPIO (desarrollo local con .env). Si no hay nada se
// mantiene el valor histórico para no romper el despliegue actual de Ansó.
const MUNICIPIO_PREDETERMINADO = CONFIG.municipio || "Cementerio Municipal de Ansó";

function AppInner() {
  const { session, loading, signOut } = useAuth();
  const [darkMode, setDarkMode] = useState(false);
  const [municipio, setMunicipio] = useState(MUNICIPIO_PREDETERMINADO);
  const [editingMunicipio, setEditingMunicipio] = useState(false);
  const [municipioInput, setMunicipioInput] = useState(municipio);

  async function handleLogout() {
    await signOut();
  }

  function saveMunicipio() {
    setMunicipio(municipioInput.trim() || MUNICIPIO_PREDETERMINADO);
    setEditingMunicipio(false);
  }

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-sm"
        style={{ background: "var(--background)", color: "var(--muted-foreground)" }}
      >
        Cargando sesión...
      </div>
    );
  }

  return (
    <div className={darkMode ? "dark" : ""} style={{ minHeight: "100vh", background: "var(--background)" }}>
      {!session ? (
        <LoginPage onLogin={() => {}} />
      ) : (
        <>
          {/* Global header */}
          <header
            className="sticky top-0 z-30 border-b"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
              {/* Logo */}
              <div
                className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                style={{ background: "var(--primary)" }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                  <polyline points="9,22 9,12 15,12 15,22" />
                </svg>
              </div>

              {/* Municipio name (editable) */}
              {editingMunicipio ? (
                <form
                  onSubmit={(e) => { e.preventDefault(); saveMunicipio(); }}
                  className="flex items-center gap-2 flex-1 min-w-0"
                >
                  <input
                    autoFocus
                    value={municipioInput}
                    onChange={(e) => setMunicipioInput(e.target.value)}
                    onBlur={saveMunicipio}
                    className="text-sm font-semibold bg-transparent border-b outline-none px-1 min-w-0 w-64"
                    style={{ borderColor: "var(--ring)", color: "var(--foreground)", fontFamily: "var(--font-display)" }}
                  />
                </form>
              ) : (
                <button
                  onClick={() => { setMunicipioInput(municipio); setEditingMunicipio(true); }}
                  className="group flex items-center gap-1.5 text-sm font-semibold truncate hover:opacity-80 transition-opacity"
                  style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}
                  title="Haz clic para editar el nombre"
                >
                  {municipio}
                  <svg className="opacity-0 group-hover:opacity-50 transition-opacity" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
              )}

              <div className="flex-1" />

              {/* Sub-label */}
              <span
                className="hidden sm:block text-xs"
                style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}
              >
                Gestión de Cementerio Municipal
              </span>

              {/* Dark mode toggle */}
              <button
                onClick={() => setDarkMode(!darkMode)}
                className="w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--muted)] cursor-pointer"
                style={{ color: "var(--muted-foreground)" }}
                title={darkMode ? "Modo claro" : "Modo oscuro"}
                aria-label={darkMode ? "Activar modo claro" : "Activar modo oscuro"}
              >
                {darkMode ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" />
                  </svg>
                )}
              </button>

              {/* Logout */}
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors hover:bg-[var(--muted)] cursor-pointer"
                style={{ color: "var(--muted-foreground)" }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                  <polyline points="16,17 21,12 16,7" /><line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span className="hidden sm:inline">Cerrar sesión</span>
              </button>
            </div>
          </header>

          <Dashboard darkMode={darkMode} municipio={municipio} onLogout={handleLogout} />
        </>
      )}
    </div>
  );
}
