import { useState, useEffect } from "react";
import type { Slot, Unit } from "../types";

interface Props {
  slot: Slot | null;
  unit: Unit | null;
  /** Aviso persistente dentro de la ficha (p. ej. conflicto con otro usuario). */
  aviso?: string | null;
  onClose: () => void;
  onSave: (slot: Slot) => void;
  onDelete: (slot: Slot) => void;
}

export default function PositionModal({ slot, unit, aviso, onClose, onSave, onDelete }: Props) {
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (slot) {
      setName(slot.name ?? "");
      setDate(slot.date ?? "");
      setNotes(slot.notes ?? "");
      setConfirmDelete(false);
    }
  }, [slot]);

  if (!slot || !unit) return null;

  const isOccupied = !!slot.name;

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!slot) return;
    onSave({ ...slot, name: name.trim() || null, date: date || null, notes: notes.trim() || null });
  }

  function handleDelete() {
    if (!slot) return;
    if (!confirmDelete) { setConfirmDelete(true); return; }
    onDelete(slot);
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.45)" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="w-full max-w-md rounded-2xl shadow-2xl border overflow-hidden"
        style={{ background: "var(--card)", borderColor: "var(--border)" }}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b flex items-start justify-between gap-4" style={{ borderColor: "var(--border)" }}>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded-full"
                style={{
                  background: isOccupied ? "var(--occupied)" : "var(--free)",
                  color: isOccupied ? "var(--primary)" : "var(--accent)",
                  fontFamily: "var(--font-mono)",
                }}
              >
                {isOccupied ? "Ocupado" : "Libre"}
              </span>
              <span className="text-xs" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                {unit.type} {unit.number}
              </span>
            </div>
            <h2 className="text-lg font-semibold" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
              {slot.position}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors hover:bg-[var(--muted)]"
            style={{ color: "var(--muted-foreground)" }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Aviso (p. ej. conflicto de concurrencia): persiste mientras esté abierta la ficha */}
        {aviso && (
          <div
            role="alert"
            className="mx-6 mt-4 rounded-lg border px-3.5 py-2.5 text-xs font-medium leading-relaxed"
            style={{
              background: "rgba(220,38,38,0.08)",
              borderColor: "rgba(220,38,38,0.35)",
              color: "#b91c1c",
            }}
          >
            {aviso}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSave} className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1.5" style={{ color: "var(--foreground)" }}>
              Nombre de la persona inhumada
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nombre completo..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm border outline-none transition-colors"
              style={{ background: "var(--background)", borderColor: "var(--border)", color: "var(--foreground)" }}
              onFocus={(e) => (e.target.style.borderColor = "var(--ring)")}
              onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" style={{ color: "var(--foreground)" }}>
              Fecha de inhumación
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm border outline-none transition-colors"
              style={{ background: "var(--background)", borderColor: "var(--border)", color: "var(--foreground)" }}
              onFocus={(e) => (e.target.style.borderColor = "var(--ring)")}
              onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1.5" style={{ color: "var(--foreground)" }}>
              Observaciones{" "}
              <span style={{ color: "var(--muted-foreground)", fontWeight: 400 }}>(opcional)</span>
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas adicionales, número de expediente, vencimiento..."
              rows={3}
              className="w-full px-3.5 py-2.5 rounded-lg text-sm border outline-none transition-colors resize-none"
              style={{ background: "var(--background)", borderColor: "var(--border)", color: "var(--foreground)" }}
              onFocus={(e) => (e.target.style.borderColor = "var(--ring)")}
              onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
            />
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3 pt-1">
            {isOccupied && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2.5 rounded-lg text-sm font-medium transition-colors"
                style={{
                  background: confirmDelete ? "#dc2626" : "var(--muted)",
                  color: confirmDelete ? "white" : "#dc2626",
                }}
              >
                {confirmDelete ? "Confirmar vaciado" : "Vaciar posición"}
              </button>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-sm font-medium"
              style={{ background: "var(--muted)", color: "var(--foreground)" }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg text-sm font-semibold transition-opacity"
              style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
            >
              Guardar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
