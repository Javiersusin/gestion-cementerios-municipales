import { useState } from "react";
import type { Zone, ZoneColorKey } from "../types";
import { ZONE_COLOR_KEYS } from "../types";
import { zoneVar } from "../utils/zoneColors";

interface Props {
  zones: Zone[];
  unitCountByZone: Record<string, number>;
  busyZoneId: string | null;
  onUpdateZone: (id: string, name: string, color?: ZoneColorKey) => void;
  onCreateZone: (name: string, color: ZoneColorKey) => void;
  onSetCount: (zoneId: string, target: number) => void;
}

const COLOR_LABELS: Record<ZoneColorKey, string> = {
  blue: "Azul",
  emerald: "Verde",
  amber: "Ámbar",
  violet: "Violeta",
  rose: "Rosa",
  teal: "Turquesa",
};

export default function ZoneManager({
  zones,
  unitCountByZone,
  busyZoneId,
  onUpdateZone,
  onCreateZone,
  onSetCount,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editColor, setEditColor] = useState<ZoneColorKey>("blue");
  const [newZoneName, setNewZoneName] = useState("");
  const [newZoneColor, setNewZoneColor] = useState<ZoneColorKey>(
    ZONE_COLOR_KEYS[zones.length % ZONE_COLOR_KEYS.length]
  );

  function startEdit(zone: Zone) {
    setEditingId(zone.id);
    setEditName(zone.name);
    setEditColor(zone.colorKey);
  }

  function commitEdit() {
    if (editingId && editName.trim()) {
      onUpdateZone(editingId, editName.trim(), editColor);
    }
    setEditingId(null);
  }

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newZoneName.trim();
    if (!trimmed) return;
    onCreateZone(trimmed, newZoneColor);
    setNewZoneName("");
    setNewZoneColor(ZONE_COLOR_KEYS[(zones.length + 1) % ZONE_COLOR_KEYS.length]);
  }

  return (
    <div className="max-w-3xl">
      <header className="mb-8">
        <h2
          className="text-xl font-semibold mb-2"
          style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}
        >
          Zonas y nichos
        </h2>
        <p className="text-sm" style={{ color: "var(--muted-foreground)" }}>
          Crea zonas, edita su nombre o color y ajusta cuántos nichos tiene cada una. Al reducir el
          número solo se eliminan los nichos vacíos de numeración más alta.
        </p>
      </header>

      {/* ── Nueva zona ── */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border p-5 mb-8"
        style={{ background: "var(--card)", borderColor: "var(--border)" }}
      >
        <p className="text-sm font-semibold mb-4" style={{ color: "var(--foreground)", fontFamily: "var(--font-display)" }}>
          Nueva zona
        </p>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <input
            type="text"
            value={newZoneName}
            onChange={(e) => setNewZoneName(e.target.value)}
            placeholder="Nombre de la zona (ej. Patio Norte)"
            required
            maxLength={60}
            className="flex-1 px-3.5 py-2.5 rounded-lg text-sm border outline-none transition-colors"
            style={{ background: "var(--background)", borderColor: "var(--border)", color: "var(--foreground)" }}
            onFocus={(e) => (e.target.style.borderColor = "var(--ring)")}
            onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
          />
          <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Color de la zona">
            {ZONE_COLOR_KEYS.map((key) => {
              const active = newZoneColor === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={COLOR_LABELS[key]}
                  title={COLOR_LABELS[key]}
                  onClick={() => setNewZoneColor(key)}
                  className="w-7 h-7 rounded-full transition-transform cursor-pointer"
                  style={{
                    background: zoneVar(key, "text"),
                    outline: active ? `2px solid ${zoneVar(key, "border")}` : "none",
                    outlineOffset: 2,
                    transform: active ? "scale(1.15)" : undefined,
                  }}
                />
              );
            })}
          </div>
          <button
            type="submit"
            disabled={!newZoneName.trim()}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer whitespace-nowrap"
            style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
          >
            Crear zona
          </button>
        </div>
      </form>

      {/* ── Listado de zonas ── */}
      <div className="flex flex-col gap-3">
        {zones.map((zone) => {
          const isEditing = editingId === zone.id;
          const isBusy = busyZoneId === zone.id;
          const count = unitCountByZone[zone.id] ?? 0;

          return (
            <div
              key={zone.id}
              className="rounded-xl border px-5 py-4 transition-shadow hover:shadow-sm"
              style={{
                background: "var(--card)",
                borderColor: "var(--border)",
                borderLeft: `4px solid ${zoneVar(zone.colorKey, "text")}`,
                opacity: isBusy ? 0.6 : 1,
                pointerEvents: isBusy ? "none" : undefined,
              }}
            >
              {isEditing ? (
                /* ── Modo edición: nombre + color ── */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    commitEdit();
                  }}
                  className="flex flex-col gap-3"
                >
                  <input
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onBlur={commitEdit}
                    maxLength={60}
                    required
                    className="px-3 py-2 rounded-lg text-sm font-medium border outline-none"
                    style={{
                      background: "var(--background)",
                      borderColor: zoneVar(editColor, "border"),
                      color: "var(--foreground)",
                    }}
                  />
                  <div className="flex items-center justify-between flex-wrap gap-3">
                    <div className="flex items-center gap-1.5" role="radiogroup" aria-label={`Color de ${zone.name}`}>
                      {ZONE_COLOR_KEYS.map((key) => {
                        const active = editColor === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={COLOR_LABELS[key]}
                            title={COLOR_LABELS[key]}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setEditColor(key)}
                            className="w-6 h-6 rounded-full transition-transform cursor-pointer"
                            style={{
                              background: zoneVar(key, "text"),
                              outline: active ? `2px solid ${zoneVar(key, "border")}` : "none",
                              outlineOffset: 2,
                              transform: active ? "scale(1.15)" : undefined,
                            }}
                          />
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setEditingId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                        style={{ background: "var(--muted)", color: "var(--foreground)" }}
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                        style={{ background: zoneVar(editColor, "text"), color: "white" }}
                      >
                        Guardar
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                /* ── Vista normal ── */
                <div className="flex items-center gap-4 flex-wrap">
                  {/* Color + nombre */}
                  <div className="flex items-center gap-3 min-w-[140px]">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                      style={{ background: zoneVar(zone.colorKey, "bg"), border: `1.5px solid ${zoneVar(zone.colorKey, "border")}` }}
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ color: zoneVar(zone.colorKey, "text") }}>
                        <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
                        {zone.name}
                      </p>
                      <button
                        onClick={() => startEdit(zone)}
                        className="text-xs mt-0.5 flex items-center gap-1 hover:opacity-70 transition-opacity cursor-pointer"
                        style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}
                        title="Editar nombre y color"
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                          <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                        </svg>
                        Editar
                      </button>
                    </div>
                  </div>

                  {/* Control de nº de nichos */}
                  <div className="sm:ml-auto flex items-center gap-2">
                    <span className="text-xs mr-1" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                      Nichos
                    </span>
                    <button
                      onClick={() => onSetCount(zone.id, Math.max(0, count - 1))}
                      disabled={count === 0 || isBusy}
                      aria-label={`Quitar un nicho de ${zone.name}`}
                      className="w-8 h-8 rounded-lg text-base font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                      style={{ background: "var(--background)", border: "1px solid var(--border)", color: "var(--foreground)" }}
                    >
                      −
                    </button>
                    <span
                      className="min-w-[3rem] text-center px-2 py-1.5 rounded-lg text-sm font-bold"
                      style={{
                        background: zoneVar(zone.colorKey, "bg"),
                        color: zoneVar(zone.colorKey, "text"),
                        fontFamily: "var(--font-mono)",
                      }}
                      aria-live="polite"
                    >
                      {count}
                    </span>
                    <button
                      onClick={() => onSetCount(zone.id, count + 1)}
                      disabled={isBusy}
                      aria-label={`Añadir un nicho a ${zone.name}`}
                      className="w-8 h-8 rounded-lg text-base font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
                      style={{ background: "var(--background)", border: "1px solid var(--border)", color: "var(--foreground)" }}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {zones.length === 0 && (
        <div className="text-center py-14 rounded-xl border border-dashed" style={{ borderColor: "var(--border)", color: "var(--muted-foreground)" }}>
          <p className="text-sm font-medium mb-1">Todavía no hay zonas</p>
          <p className="text-xs">Crea la primera zona con el formulario superior</p>
        </div>
      )}

      <p className="text-xs mt-6 leading-relaxed" style={{ color: "var(--muted-foreground)" }}>
        Los nichos se
        crean vacíos y con numeración secuencial.
      </p>
    </div>
  );
}
