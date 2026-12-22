import { useEffect, useRef, useState } from "react";
import type { Unit, Zone, Slot, Position } from "../types";
import { zoneVar } from "../utils/zoneColors";

interface Props {
  unit: Unit;
  zone: Zone | undefined;
  onSlotClick: (slot: Slot, unit: Unit) => void;
  onDelete?: (unit: Unit) => void;
  /** Si se pasa, muestra el engranaje de ajustes (activar/quitar 5ª posición). */
  onToggleFifth?: (unit: Unit) => void;
  /** Si se pasa, permite editar el comentario/nota de la unidad. */
  onSetLabel?: (unit: Unit, label: string) => void;
  busy?: boolean;
}

const POSITION_GRID: Position[][] = [
  ["Arriba Izquierda", "Arriba Derecha"],
  ["Abajo Izquierda", "Abajo Derecha"],
];

const SHORT_LABELS: Record<Position, string> = {
  "Arriba Izquierda": "A.Izq",
  "Arriba Derecha": "A.Der",
  "Abajo Izquierda": "B.Izq",
  "Abajo Derecha": "B.Der",
  Centro: "Centro",
};

export default function UnitCard({ unit, zone, onSlotClick, onDelete, onToggleFifth, onSetLabel, busy }: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const gearRef = useRef<HTMLDivElement>(null);
  const slotMap = Object.fromEntries(unit.slots.map((s) => [s.position, s]));
  const occupiedCount = unit.slots.filter((s) => s.name).length;
  const hasFifth = !!slotMap["Centro"];
  const fifthOccupied = hasFifth && !!slotMap["Centro"].name;

  // Cierra el panel de ajustes con Escape
  useEffect(() => {
    if (!settingsOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSettingsOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen]);

  const zoneAccent = zone ? zoneVar(zone.colorKey, "text") : undefined;
  const zoneBg = zone ? zoneVar(zone.colorKey, "bg") : undefined;
  const zoneBorder = zone ? zoneVar(zone.colorKey, "border") : undefined;

  return (
    <div
      className="rounded-xl border overflow-visible transition-shadow hover:shadow-md"
      style={{
        background: "var(--card)",
        borderColor: "var(--border)",
        ...(zoneAccent ? { borderTop: `3px solid ${zoneAccent}` } : {}),
        opacity: busy ? 0.6 : 1,
      }}
    >
      {/* Card header */}
      <div className="px-4 py-3 border-b" style={{ borderColor: "var(--border)" }}>
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="text-xs font-semibold px-2 py-0.5 rounded-md flex-shrink-0"
              style={{
                background: unit.type === "Columbario" ? "var(--secondary)" : "var(--muted)",
                color: unit.type === "Columbario" ? "var(--primary)" : "var(--muted-foreground)",
                fontFamily: "var(--font-mono)",
              }}
            >
              {unit.type}
            </span>
            <span className="font-semibold text-base" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
              N.º {unit.number}
            </span>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            {zone && zoneBg && zoneAccent && zoneBorder && (
              <span
                className="text-xs px-2 py-0.5 rounded-full truncate max-w-[80px]"
                style={{ background: zoneBg, color: zoneAccent, fontFamily: "var(--font-mono)", border: `1px solid ${zoneBorder}` }}
                title={zone.name}
              >
                {zone.name}
              </span>
            )}
            <span className="text-xs mr-1" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
              {occupiedCount}/{unit.slots.length}
            </span>

          {/* Ajustes (engranaje): activar/quitar quinta posición */}
          {onToggleFifth && (
            <div className="relative" ref={gearRef}>
              <button
                onClick={() => setSettingsOpen((o) => !o)}
                aria-label={`Ajustes de ${unit.type.toLowerCase()} ${unit.number}`}
                aria-expanded={settingsOpen}
                title="Ajustes de la unidad"
                className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--muted)] cursor-pointer ${settingsOpen ? "bg-[var(--muted)]" : ""}`}
                style={{ color: settingsOpen ? "var(--primary)" : "var(--muted-foreground)" }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
                </svg>
              </button>

              {settingsOpen && (
                <>
                  {/* Capa invisible para cerrar al hacer clic fuera */}
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setSettingsOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="group"
                    aria-label={`Ajustes de ${unit.type.toLowerCase()} ${unit.number}`}
                    className="absolute right-0 top-full mt-2 z-40 w-60 rounded-xl border shadow-xl p-4"
                    style={{ background: "var(--card)", borderColor: "var(--border)" }}
                  >
                    <p className="text-xs font-semibold mb-3 uppercase tracking-wide" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                      Posiciones
                    </p>
                    <button
                      role="switch"
                      aria-checked={hasFifth}
                      disabled={busy || (hasFifth && fifthOccupied)}
                      onClick={() => onToggleFifth(unit)}
                      className="w-full flex items-center justify-between gap-3 py-1 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <span className="text-sm text-left" style={{ color: "var(--foreground)" }}>
                        Quinta posición
                        {hasFifth && fifthOccupied && (
                          <span className="block text-xs mt-0.5" style={{ color: "var(--muted-foreground)" }}>
                            Ocupada — vacíala antes de quitarla
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        className="relative inline-flex flex-shrink-0 w-10 h-6 rounded-full transition-colors"
                        style={{
                          background: hasFifth ? "var(--primary)" : "var(--muted)",
                          border: "1px solid var(--border)",
                          opacity: busy || (hasFifth && fifthOccupied) ? 0.5 : 1,
                        }}
                      >
                        <span
                          className="absolute top-1/2 -translate-y-1/2 w-[18px] h-[18px] rounded-full transition-all"
                          style={{ left: hasFifth ? "calc(100% - 20px)" : "2px", background: "white", boxShadow: "0 1px 2px rgba(0,0,0,0.25)" }}
                        />
                      </span>
                    </button>
                    <p className="text-xs mt-3 leading-relaxed" style={{ color: "var(--muted-foreground)" }}>
                      Las unidades tienen 4 posiciones. Activa la quinta para habilitar una posición
                      adicional central.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {onDelete && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDelete(unit);
              }}
              className="p-1 rounded-md transition-colors hover:bg-[rgba(220,38,38,0.1)] cursor-pointer"
              style={{ color: "#dc2626" }}
              title={`Eliminar ${unit.type.toLowerCase()} ${unit.number}`}
              aria-label={`Eliminar ${unit.type.toLowerCase()} ${unit.number}`}
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polyline points="3,6 5,6 21,6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
              </svg>
            </button>
          )}
          </div>
        </div>

        {/* Comentario / nota editable de la unidad (debajo del número) */}
        {onSetLabel && (
          <div className="mt-1.5">
            {editingLabel ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onSetLabel(unit, labelDraft.trim());
                  setEditingLabel(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  autoFocus
                  value={labelDraft}
                  onChange={(e) => setLabelDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditingLabel(false);
                  }}
                  maxLength={120}
                  aria-label={`Comentario de ${unit.type.toLowerCase()} ${unit.number}`}
                  placeholder="Nombre, título o nota..."
                  className="flex-1 min-w-0 px-2 py-1 rounded-md text-xs border outline-none"
                  style={{
                    background: "var(--background)",
                    borderColor: "var(--ring)",
                    color: "var(--foreground)",
                  }}
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded-md text-xs font-semibold transition-colors hover:bg-[rgba(29,77,138,0.1)] cursor-pointer flex-shrink-0"
                  style={{ color: "var(--primary)" }}
                >
                  Guardar
                </button>
              </form>
            ) : unit.label ? (
              <button
                onClick={() => {
                  setLabelDraft(unit.label);
                  setEditingLabel(true);
                }}
                className="w-full text-left group/label cursor-pointer"
                title="Editar comentario"
                aria-label={`Editar comentario: ${unit.label}`}
              >
                <span
                  className="inline-flex items-center gap-1 max-w-full px-1.5 py-0.5 rounded-md text-xs italic truncate transition-colors group-hover/label:bg-[var(--muted)]"
                  style={{ color: "var(--muted-foreground)", background: "var(--muted)" }}
                >
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                  <span className="truncate">{unit.label}</span>
                </span>
              </button>
            ) : (
              <button
                onClick={() => {
                  setLabelDraft("");
                  setEditingLabel(true);
                }}
                className="text-xs italic opacity-50 hover:opacity-100 transition-opacity cursor-pointer inline-flex items-center gap-1 px-1 py-0.5 rounded-md hover:bg-[var(--muted)]"
                style={{ color: "var(--muted-foreground)" }}
                aria-label={`Añadir comentario a ${unit.type.toLowerCase()} ${unit.number}`}
              >
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                Añadir comentario
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2×2 position grid */}
      <div className="p-3 grid grid-cols-2 gap-2">
        {POSITION_GRID.flat().map((pos) => {
          const slot = slotMap[pos];
          const occupied = !!slot?.name;
          return (
            <button
              key={pos}
              onClick={() => onSlotClick(slot, unit)}
              title={occupied ? slot.name ?? "" : `${pos} — Libre`}
              className="relative group rounded-lg px-2.5 py-2 text-left transition-all cursor-pointer border"
              style={{
                background: occupied ? "var(--occupied)" : "var(--free)",
                borderColor: occupied ? "rgba(29,77,138,0.2)" : "rgba(45,106,79,0.2)",
                minHeight: 64,
              }}
            >
              <span
                className="block text-[10px] font-semibold mb-1 leading-none"
                style={{ color: occupied ? "var(--primary)" : "var(--accent)", fontFamily: "var(--font-mono)" }}
              >
                {SHORT_LABELS[pos]}
              </span>
              {occupied ? (
                <span className="block text-xs font-medium leading-snug line-clamp-2" style={{ color: "var(--foreground)" }}>
                  {slot.name}
                </span>
              ) : (
                <span className="block text-xs italic" style={{ color: "var(--accent)", opacity: 0.75 }}>
                  Libre
                </span>
              )}
              <div
                className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                style={{ background: "rgba(0,0,0,0.06)" }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: occupied ? "var(--primary)" : "var(--accent)" }} aria-hidden="true">
                  <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                  <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                </svg>
              </div>
            </button>
          );
        })}

        {/* Quinta posición (opcional), a ancho completo bajo la rejilla */}
        {hasFifth && (
          <button
            onClick={() => onSlotClick(slotMap["Centro"], unit)}
            title={slotMap["Centro"].name ?? "Centro — Libre"}
            className="col-span-2 relative group rounded-lg px-2.5 py-2 text-left transition-all cursor-pointer border"
            style={{
              background: fifthOccupied ? "var(--occupied)" : "var(--free)",
              borderColor: fifthOccupied ? "rgba(29,77,138,0.2)" : "rgba(45,106,79,0.2)",
              minHeight: 56,
            }}
          >
            <span
              className="block text-[10px] font-semibold mb-1 leading-none"
              style={{ color: fifthOccupied ? "var(--primary)" : "var(--accent)", fontFamily: "var(--font-mono)" }}
            >
              {SHORT_LABELS["Centro"]}
            </span>
            {fifthOccupied ? (
              <span className="block text-xs font-medium leading-snug line-clamp-2" style={{ color: "var(--foreground)" }}>
                {slotMap["Centro"].name}
              </span>
            ) : (
              <span className="block text-xs italic" style={{ color: "var(--accent)", opacity: 0.75 }}>
                Libre
              </span>
            )}
            <div
              className="absolute inset-0 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
              style={{ background: "rgba(0,0,0,0.06)" }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: fifthOccupied ? "var(--primary)" : "var(--accent)" }} aria-hidden="true">
                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
              </svg>
            </div>
          </button>
        )}
      </div>
    </div>
  );
}
