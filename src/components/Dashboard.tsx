import { useState, useMemo, useEffect, useCallback } from "react";
import type { Unit, Zone, Slot, ZoneColorKey } from "../types";
import UnitCard from "./UnitCard";
import PositionModal from "./PositionModal";
import ZoneManager from "./ZoneManager";
import Toast, { type ToastMessage } from "./Toast";
import { exportCSV, exportPDF } from "../utils/export";
import { zoneVar } from "../utils/zoneColors";
import {
  fetchZones,
  fetchUnits,
  saveSlot as saveSlotDb,
  clearSlot as clearSlotDb,
  updateZone as updateZoneDb,
  createZone as createZoneDb,
  createUnit as createUnitDb,
  createColumbariosAt as createColumbariosAtDb,
  setUnitLabel as setUnitLabelDb,
  addFifthSlot as addFifthSlotDb,
  deleteSlotsIfFree as deleteSlotsIfFreeDb,
  deleteUnitIfFree as deleteUnitIfFreeDb,
  ajustarNichosZona as ajustarNichosZonaDb,
  type GuardarPosicionResult,
} from "../services/cementerio";

interface Props {
  darkMode: boolean;
  municipio: string;
  onLogout: () => void;
}

type Tab = "listado" | "exportar" | "zonas";

/** Unidades mostradas por página en cada sección del listado. */
const PAGE_SIZE = 32;

/** Aviso dentro de la ficha cuando otro usuario guardó la posición antes. */
const AVISO_CONFLICTO =
  "Este hueco fue modificado por otro usuario mientras lo editabas. " +
  "Se muestran los datos actuales: revísalos y vuelve a guardar.";

export default function Dashboard({ darkMode: _darkMode, municipio, onLogout: _onLogout }: Props) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [zones, setZones] = useState<Zone[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [selectedUnit, setSelectedUnit] = useState<Unit | null>(null);
  /** Aviso que se muestra dentro de la ficha de posición (conflicto, etc.). */
  const [avisoFicha, setAvisoFicha] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filterType, setFilterType] = useState<"Todos" | "Columbario" | "Nicho">("Todos");
  const [filterOccupied, setFilterOccupied] = useState<"Todos" | "Ocupados" | "Libres">("Todos");
  const [filterZoneId, setFilterZoneId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [toastCounter, setToastCounter] = useState(0);
  const [activeTab, setActiveTab] = useState<Tab>("listado");
  const [busyZoneId, setBusyZoneId] = useState<string | null>(null);
  const [sectionPages, setSectionPages] = useState<Record<string, number>>({});

  const reload = useCallback(async () => {
    try {
      setDataError("");
      const [dbZones, dbUnits] = await Promise.all([fetchZones(), fetchUnits()]);
      setZones(dbZones);
      setUnits(dbUnits);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Error al cargar los datos");
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const zoneMap = useMemo(() => Object.fromEntries(zones.map((z) => [z.id, z])), [zones]);

  function addToast(text: string, type: "success" | "error" = "success") {
    const id = toastCounter + 1;
    setToastCounter(id);
    setToasts((prev) => [...prev, { id, text, type }]);
  }

  function dismissToast(id: number) {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }

  function handleSlotClick(slot: Slot, unit: Unit) {
    setSelectedSlot(slot);
    setSelectedUnit(unit);
    setAvisoFicha(null);
  }

  async function handleSave(updated: Slot) {
    try {
      const resultado = await saveSlotDb(
        updated.id,
        { name: updated.name, date: updated.date, notes: updated.notes },
        updated.updatedAt
      );
      aplicarGuardado(updated, resultado, "Cambios guardados correctamente");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al guardar", "error");
    }
  }

  async function handleDelete(slot: Slot) {
    try {
      const resultado = await clearSlotDb(slot.id, slot.updatedAt);
      aplicarGuardado(slot, resultado, "Posición vaciada");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al vaciar la posición", "error");
    }
  }

  /**
   * Comparte el resultado de guardar/vaciar: la tarjeta siempre se actualiza
   * con lo que hay REALMENTE en la base de datos.
   *
   * Si la RPC devuelve `conflicto` es que otro usuario guardó después de que
   * abriéramos la ficha: NO se sobrescribe, se dejan los valores actuales en
   * el formulario y se avisa, para que el usuario decida de nuevo.
   */
  function aplicarGuardado(
    slot: Slot,
    resultado: GuardarPosicionResult,
    mensajeExito: string
  ) {
    if (resultado.estado === "no_encontrada") {
      addToast("Esta posición ya no existe: se han recargado los datos", "error");
      setAvisoFicha(null);
      setSelectedSlot(null);
      setSelectedUnit(null);
      reload();
      return;
    }

    const servidor = resultado.posicion;
    setUnits((prev) =>
      prev.map((u) =>
        u.id === slot.unitId
          ? {
              ...u,
              slots: u.slots.map((s) =>
                s.id === slot.id
                  ? {
                      ...s,
                      name: servidor.name,
                      date: servidor.date,
                      notes: servidor.notes,
                      updatedAt: servidor.updatedAt,
                    }
                  : s
              ),
            }
          : u
      )
    );

    if (resultado.estado === "conflicto") {
      // Ficha abierta con los valores actuales de la BD (el modal se
      // re-inicializa porque `slot` es un objeto nuevo) y aviso persistente
      // mientras siga abierta: no se sobrescribe nada.
      setSelectedSlot({ ...slot, ...servidor });
      setAvisoFicha(AVISO_CONFLICTO);
      return;
    }

    setAvisoFicha(null);
    addToast(mensajeExito);
    setSelectedSlot(null);
    setSelectedUnit(null);
  }

  async function handleUpdateZone(id: string, name: string, color?: ZoneColorKey) {
    try {
      await updateZoneDb(id, { nombre: name, ...(color ? { color } : {}) });
      setZones((prev) =>
        prev.map((z) => (z.id === id ? { ...z, name, ...(color ? { colorKey: color } : {}) } : z))
      );
      addToast("Zona actualizada");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al actualizar la zona", "error");
    }
  }

  async function handleCreateZone(name: string, color: ZoneColorKey) {
    try {
      const zone = await createZoneDb(name, color);
      setZones((prev) => [...prev, zone]);
      addToast(`Zona "${zone.name}" creada`);
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al crear la zona", "error");
    }
  }

  /**
   * Ajusta el número de nichos de una zona. Todo (crear y/o borrar) ocurre en
   * UNA transacción dentro de la RPC: o se llega al objetivo o no cambia nada,
   * y la comprobación de que un nicho esté vacío se hace allí mismo.
   */
  async function handleSetZoneCount(zoneId: string, target: number) {
    const zone = zones.find((z) => z.id === zoneId);
    if (!zone || target < 0) return;

    const current = units.filter((u) => u.type === "Nicho" && u.zoneId === zoneId).length;
    if (target === current) return;

    setBusyZoneId(zoneId);
    try {
      const ajuste = await ajustarNichosZonaDb(zoneId, target);

      if (ajuste.creados > 0) {
        addToast(
          `${ajuste.creados} ${ajuste.creados === 1 ? "nicho añadido" : "nichos añadidos"} a ${zone.name}`
        );
      }
      if (ajuste.borrados > 0) {
        addToast(
          `${ajuste.borrados} ${
            ajuste.borrados === 1 ? "nicho vacío eliminado" : "nichos vacíos eliminados"
          }`
        );
      }
      if (ajuste.bloqueado_en !== null && ajuste.bloqueado_en !== undefined) {
        addToast(
          `No se puede reducir: el nicho ${ajuste.bloqueado_en} de ${zone.name} está ocupado`,
          "error"
        );
      }

      setUnits(await fetchUnits());
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al ajustar los nichos", "error");
    } finally {
      setBusyZoneId(null);
    }
  }

  async function handleAddUnit(type: Unit["type"], number: number, zoneId: string | null) {
    try {
      const unit = await createUnitDb({ type, number, zoneId });
      setUnits((prev) => [...prev, unit]);
      addToast(`${unit.type} ${unit.number} creado`);
    } catch (err) {
      addToast(
        err instanceof Error ? err.message : "Error al crear la unidad (¿ya existe?)",
        "error"
      );
    }
  }

  /** Crea `count` columbarios rellenando primero los números libres (p. ej. el 1 borrado) y luego a continuación del máximo. */
  async function handleAddColumbarios(count: number) {
    const taken = units.filter((u) => u.type === "Columbario").map((u) => u.number);
    const numbers = nextFreeColumbarioNumbers(taken, count);
    setBusyZoneId("columbarios");
    try {
      const created = await createColumbariosAtDb(numbers);
      setUnits((prev) => [...prev, ...created]);
      addToast(
        count === 1
          ? `Columbario ${numbers[0]} creado`
          : `${count} columbarios creados: ${formatNumberRanges(numbers)}`
      );
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al crear los columbarios", "error");
    } finally {
      setBusyZoneId(null);
    }
  }

  /** Guarda el comentario/nota de una unidad. */
  async function handleSetLabel(unit: Unit, label: string) {
    if (label === unit.label) return;
    setBusyZoneId(unit.id);
    try {
      await setUnitLabelDb(unit, label);
      setUnits((prev) =>
        prev.map((u) => (u.id === unit.id ? { ...u, label } : u))
      );
      addToast(label ? "Comentario guardado" : "Comentario eliminado");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al guardar el comentario", "error");
    } finally {
      setBusyZoneId(null);
    }
  }

  /** Activa o desactiva la quinta posición de una unidad (engranaje en la tarjeta). */
  async function handleToggleFifth(unit: Unit) {
    const fifth = unit.slots.find((s) => s.position === "Centro");
    setBusyZoneId(unit.id);
    try {
      if (!fifth) {
        await addFifthSlotDb(unit);
        addToast(`Quinta posición activada en ${unit.type.toLowerCase()} ${unit.number}`);
      } else {
        if (fifth.name) {
          addToast("La quinta posición está ocupada: vacíala antes de quitarla", "error");
          return;
        }
        // La base de datos vuelve a comprobar que siga libre dentro de su
        // transacción: si otro usuario la ocupó mientras tanto, no borra nada.
        await deleteSlotsIfFreeDb([fifth.id]);
        addToast(`Quinta posición quitada de ${unit.type.toLowerCase()} ${unit.number}`);
      }
      setUnits(await fetchUnits());
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al ajustar la quinta posición", "error");
    } finally {
      setBusyZoneId(null);
    }
  }

  async function handleDeleteUnit(unit: Unit) {
    // Aviso rápido con lo que se ve en pantalla; la comprobación de verdad la
    // hace la RPC dentro de su transacción (por si la lista está desfasada).
    if (unit.slots.some((s) => s.name)) {
      addToast(
        `No se puede eliminar: ${unit.type.toLowerCase()} ${unit.number} tiene posiciones ocupadas. Vácialas primero.`,
        "error"
      );
      return;
    }
    if (
      !window.confirm(
        `¿Eliminar ${unit.type.toLowerCase()} ${unit.number} y todas sus posiciones? Esta acción no se puede deshacer.`
      )
    ) {
      return;
    }
    try {
      await deleteUnitIfFreeDb(unit.id);
      setUnits((prev) => prev.filter((u) => u.id !== unit.id));
      addToast("Unidad eliminada");
    } catch (err) {
      addToast(err instanceof Error ? err.message : "Error al eliminar la unidad", "error");
    }
  }

  const filteredUnits = useMemo(() => {
    const q = query.toLowerCase().trim();
    const matches = units.filter((u) => {
      // Zone filter only applies to nichos; columbarios are always "general"
      if (filterZoneId) {
        if (u.type === "Columbario") return false; // hide columbarios when a zone is selected
        if (u.zoneId !== filterZoneId) return false;
      }
      if (filterType !== "Todos" && u.type !== filterType) return false;
      if (filterOccupied === "Ocupados" && !u.slots.some((s) => s.name)) return false;
      if (filterOccupied === "Libres" && u.slots.every((s) => s.name)) return false;
      if (!q) return true;
      const matchNumber = String(u.number).includes(q) || `${u.type} ${u.number}`.toLowerCase().includes(q);
      const matchName = u.slots.some((s) => s.name?.toLowerCase().includes(q));
      const matchDate = u.slots.some((s) => s.date?.includes(q));
      const matchZone = u.zoneId ? zoneMap[u.zoneId]?.name.toLowerCase().includes(q) : false;
      const matchLabel = !!q && u.label.toLowerCase().includes(q);
      return matchNumber || matchName || matchDate || matchZone || matchLabel;
    });
    // Orden fijo por número: el N.º 1 siempre aparece primero, se cree cuando se cree
    return matches.sort((a, b) => a.number - b.number);
  }, [units, query, filterType, filterOccupied, filterZoneId, zoneMap]);

  const stats = useMemo(() => {
    const total = units.reduce((acc, u) => acc + u.slots.length, 0);
    const occupied = units.reduce((acc, u) => acc + u.slots.filter((s) => s.name).length, 0);
    return { total, occupied, free: total - occupied };
  }, [units]);

  const unitCountByZone = useMemo(
    () => Object.fromEntries(zones.map((z) => [z.id, units.filter((u) => u.zoneId === z.id && u.type === "Nicho").length])),
    [zones, units]
  );

  const columbarios = useMemo(() => filteredUnits.filter((u) => u.type === "Columbario"), [filteredUnits]);
  const nichos = useMemo(() => filteredUnits.filter((u) => u.type === "Nicho"), [filteredUnits]);

  const hasActiveFilter = query !== "" || filterType !== "Todos" || filterOccupied !== "Todos" || filterZoneId !== null;

  // Nichos grouped by zone (used in all-zones view), ordenados por número
  const groupedNichosByZone = useMemo(
    () =>
      zones
        .map((zone) => ({
          zone,
          units: nichos.filter((u) => u.zoneId === zone.id).sort((a, b) => a.number - b.number),
        }))
        .filter((g) => g.units.length > 0),
    [nichos, zones]
  );

  // Reiniciar paginación al cambiar búsqueda o filtros
  useEffect(() => {
    setSectionPages({});
  }, [query, filterType, filterOccupied, filterZoneId]);

  function pageFor(key: string): number {
    return sectionPages[key] ?? 1;
  }

  function setPageFor(key: string, page: number) {
    setSectionPages((prev) => ({ ...prev, [key]: page }));
  }

  const TABS: { id: Tab; label: string }[] = [
    { id: "listado", label: "Listado" },
    { id: "exportar", label: "Exportar" },
    { id: "zonas", label: "Gestionar zonas" },
  ];

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "var(--background)" }}>
      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-8">
        {loadingData ? (
          <p className="text-sm py-20 text-center" style={{ color: "var(--muted-foreground)" }}>
            Cargando datos del cementerio...
          </p>
        ) : dataError ? (
          <div className="text-center py-20">
            <p className="text-base font-medium mb-2" style={{ color: "#b91c1c" }}>
              No se pudieron cargar los datos
            </p>
            <p className="text-sm mb-4" style={{ color: "var(--muted-foreground)" }}>
              {dataError}
            </p>
            <button
              onClick={() => {
                setLoadingData(true);
                reload();
              }}
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
            >
              Reintentar
            </button>
          </div>
        ) : (
          <>
          {/* Stats bar */}
        <div className="grid grid-cols-3 gap-4 mb-8">
          {[
            { label: "Total posiciones", value: stats.total },
            { label: "Ocupadas", value: stats.occupied, color: "var(--primary)" },
            { label: "Libres", value: stats.free, color: "var(--accent)" },
          ].map(({ label, value, color }) => (
            <div key={label} className="rounded-xl border px-5 py-4" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
              <p className="text-xs font-medium mb-1" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                {label}
              </p>
              <p className="text-3xl font-bold" style={{ fontFamily: "var(--font-display)", color: color ?? "var(--foreground)" }}>
                {value}
              </p>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 mb-6 border-b" style={{ borderColor: "var(--border)" }}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="px-4 py-2.5 text-sm font-medium transition-colors relative cursor-pointer"
              style={{
                color: activeTab === tab.id ? "var(--primary)" : "var(--muted-foreground)",
                borderBottom: activeTab === tab.id ? "2px solid var(--primary)" : "2px solid transparent",
                marginBottom: -1,
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── LISTADO ── */}
        {activeTab === "listado" && (
          <>
            {/* Zone filter chips */}
            <div className="flex flex-wrap gap-2 mb-4">
              <button
                onClick={() => setFilterZoneId(null)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer"
                style={
                  filterZoneId === null
                    ? { background: "var(--primary)", color: "var(--primary-foreground)", borderColor: "var(--primary)" }
                    : { background: "var(--card)", color: "var(--muted-foreground)", borderColor: "var(--border)" }
                }
              >
                Todas las zonas
              </button>
              {zones.map((zone) => {
                const active = filterZoneId === zone.id;
                return (
                  <button
                    key={zone.id}
                    onClick={() => setFilterZoneId(active ? null : zone.id)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer"
                    style={{
                      background: active ? zoneVar(zone.colorKey, "text") : zoneVar(zone.colorKey, "bg"),
                      color: active ? "white" : zoneVar(zone.colorKey, "text"),
                      borderColor: zoneVar(zone.colorKey, "border"),
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ background: active ? "rgba(255,255,255,0.7)" : zoneVar(zone.colorKey, "text") }}
                    />
                    {zone.name}
                  </button>
                );
              })}
            </div>

            {/* Search + type/occupancy filters */}
            <div className="flex flex-col sm:flex-row gap-3 mb-6">
              <div className="relative flex-1">
                <svg className="absolute left-3.5 top-1/2 -translate-y-1/2" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ color: "var(--muted-foreground)" }}>
                  <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar por nombre, número, zona, fecha..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-lg text-sm border outline-none transition-colors"
                  style={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}
                  onFocus={(e) => (e.target.style.borderColor = "var(--ring)")}
                  onBlur={(e) => (e.target.style.borderColor = "var(--border)")}
                />
              </div>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as typeof filterType)}
                className="px-3.5 py-2.5 rounded-lg text-sm border outline-none cursor-pointer"
                style={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}
              >
                <option>Todos</option>
                <option>Columbario</option>
                <option>Nicho</option>
              </select>
              <select
                value={filterOccupied}
                onChange={(e) => setFilterOccupied(e.target.value as typeof filterOccupied)}
                className="px-3.5 py-2.5 rounded-lg text-sm border outline-none cursor-pointer"
                style={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}
              >
                <option>Todos</option>
                <option>Ocupados</option>
                <option>Libres</option>
              </select>
            </div>

            <p className="text-xs mb-5" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
              Mostrando {filteredUnits.length} de {units.length} unidades
            </p>

            {filteredUnits.length === 0 ? (
              <div className="text-center py-20" style={{ color: "var(--muted-foreground)" }}>
                <p className="text-lg font-medium mb-2">Sin resultados</p>
                <p className="text-sm">Prueba con otro término de búsqueda o cambia los filtros</p>
              </div>
            ) : filterZoneId ? (
              // Single zone selected — show only that zone's nichos
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {filteredUnits
                    .slice((pageFor(`zone-${filterZoneId}`) - 1) * PAGE_SIZE, pageFor(`zone-${filterZoneId}`) * PAGE_SIZE)
                    .map((unit) => (
                      <UnitCard
                        key={unit.id}
                        unit={unit}
                        zone={unit.zoneId ? zoneMap[unit.zoneId] : undefined}
                        onSlotClick={handleSlotClick}
                        onDelete={handleDeleteUnit}
                        onToggleFifth={handleToggleFifth}
                        onSetLabel={handleSetLabel}
                        busy={busyZoneId === unit.id}
                      />
                    ))}
                </div>
                <Pager
                  id={`zona-${zoneMap[filterZoneId]?.name ?? ""}`}
                  page={pageFor(`zone-${filterZoneId}`)}
                  pageCount={Math.ceil(filteredUnits.length / PAGE_SIZE)}
                  onChange={(p) => setPageFor(`zone-${filterZoneId}`, p)}
                />
              </>
            ) : (
              // All zones — columbarios first (general), then nichos grouped by zone
              <div className="flex flex-col gap-10">
                {/* Columbarios — general, no zone */}
                {columbarios.length > 0 && filterType !== "Nicho" && (
                  <section>
                    <div className="flex items-center gap-3 mb-4 pb-3 border-b" style={{ borderColor: "var(--border)" }}>
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: "var(--muted-foreground)" }} />
                      <h3 className="text-base font-semibold" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
                        Columbarios
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: "var(--muted)", color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                        {columbarios.length} {columbarios.length === 1 ? "unidad" : "unidades"} · General
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {columbarios
                        .slice((pageFor("columbarios") - 1) * PAGE_SIZE, pageFor("columbarios") * PAGE_SIZE)
                        .map((unit) => (
                          <UnitCard
                            key={unit.id}
                            unit={unit}
                            zone={undefined}
                            onSlotClick={handleSlotClick}
                            onDelete={handleDeleteUnit}
                            onToggleFifth={handleToggleFifth}
                            onSetLabel={handleSetLabel}
                            busy={busyZoneId === unit.id}
                          />
                        ))}
                    </div>
                    <Pager
                      id="columbarios"
                      page={pageFor("columbarios")}
                      pageCount={Math.ceil(columbarios.length / PAGE_SIZE)}
                      onChange={(p) => setPageFor("columbarios", p)}
                    />
                  </section>
                )}

                {/* Nichos grouped by zone */}
                {filterType !== "Columbario" && groupedNichosByZone.map(({ zone, units: zoneUnits }) => {
                  const pageKey = `zone-${zone.id}`;
                  const page = pageFor(pageKey);
                  return (
                  <section key={zone.id}>
                    <div className="flex items-center gap-3 mb-4 pb-3 border-b" style={{ borderColor: zoneVar(zone.colorKey, "border") }}>
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: zoneVar(zone.colorKey, "text") }} />
                      <h3 className="text-base font-semibold" style={{ fontFamily: "var(--font-display)", color: zoneVar(zone.colorKey, "text") }}>
                        {zone.name}
                      </h3>
                      <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: zoneVar(zone.colorKey, "bg"), color: zoneVar(zone.colorKey, "text"), fontFamily: "var(--font-mono)" }}>
                        {zoneUnits.length} {zoneUnits.length === 1 ? "nicho" : "nichos"}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {zoneUnits.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((unit) => (
                        <UnitCard
                          key={unit.id}
                          unit={unit}
                          zone={zone}
                          onSlotClick={handleSlotClick}
                          onDelete={handleDeleteUnit}
                          onToggleFifth={handleToggleFifth}
                          onSetLabel={handleSetLabel}
                          busy={busyZoneId === unit.id}
                        />
                      ))}
                    </div>
                    <Pager
                      id={`zona-${zone.name}`}
                      page={page}
                      pageCount={Math.ceil(zoneUnits.length / PAGE_SIZE)}
                      onChange={(p) => setPageFor(pageKey, p)}
                    />
                  </section>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* ── EXPORTAR ── */}
        {activeTab === "exportar" && (
          <ExportTab
            units={filteredUnits}
            allUnits={units}
            zones={zones}
            municipio={municipio}
            hasFilter={hasActiveFilter}
          />
        )}

        {/* ── ZONAS ── */}
        {activeTab === "zonas" && (
          <div className="flex flex-col gap-12">
            <ZoneManager
              zones={zones}
              unitCountByZone={unitCountByZone}
              busyZoneId={busyZoneId}
              onUpdateZone={handleUpdateZone}
              onCreateZone={handleCreateZone}
              onSetCount={handleSetZoneCount}
            />
            <section className="max-w-3xl">
              <header className="mb-4">
                <h2
                  className="text-xl font-semibold mb-2"
                  style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}
                >
                  Columbarios
                </h2>
                <p className="text-sm" style={{ color: "var(--muted-foreground)" }}>
                  Los columbarios son unidades generales del recinto, sin zona asignada. Marca
                  cuántos quieres añadir y se crearán numerados automáticamente, cada uno con sus
                  4 posiciones vacías.
                </p>
              </header>
              <div className="rounded-xl border p-5 mb-6 flex items-center gap-4" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
                <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: "var(--muted)" }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--muted-foreground)" }}>
                    <rect x="4" y="3" width="16" height="18" rx="2" />
                    <line x1="9" y1="8" x2="15" y2="8" /><line x1="9" y1="12" x2="15" y2="12" /><line x1="9" y1="16" x2="15" y2="16" />
                  </svg>
                </div>
                <div>
                  <p className="font-semibold text-sm" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
                    {columbarios.length} {columbarios.length === 1 ? "columbario" : "columbarios"}
                  </p>
                  <p className="text-xs" style={{ color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}>
                    General · {columbarios.reduce((acc, u) => acc + u.slots.filter((s) => s.name).length, 0)} posiciones ocupadas
                  </p>
                </div>
              </div>
              <AddColumbarioForm
                takenNumbers={units.filter((u) => u.type === "Columbario").map((u) => u.number)}
                busy={busyZoneId === "columbarios"}
                onAdd={handleAddColumbarios}
              />
            </section>
          </div>
        )}
        </>
        )}
      </main>

      <PositionModal
        slot={selectedSlot}
        unit={selectedUnit}
        aviso={avisoFicha}
        onClose={() => {
          setSelectedSlot(null);
          setSelectedUnit(null);
          setAvisoFicha(null);
        }}
        onSave={handleSave}
        onDelete={handleDelete}
      />

      <Toast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

// ── Pagination (32 por página) ──────────────────────────────────────────────

interface PagerProps {
  id: string;
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}

function Pager({ id, page, pageCount, onChange }: PagerProps) {
  if (pageCount <= 1) return null;

  // Ventana de páginas: primera, última y vecinas de la actual, con "…"
  const pages: (number | "…")[] = [];
  for (let p = 1; p <= pageCount; p++) {
    if (p === 1 || p === pageCount || Math.abs(p - page) <= 1) {
      pages.push(p);
    } else if (pages[pages.length - 1] !== "…") {
      pages.push("…");
    }
  }

  return (
    <nav
      aria-label={`Paginación de ${id}`}
      className="flex items-center justify-center gap-1.5 mt-6 flex-wrap"
    >
      <button
        onClick={() => onChange(page - 1)}
        disabled={page === 1}
        aria-label="Página anterior"
        className="w-9 h-9 rounded-lg border text-sm font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
        style={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}
      >
        ‹
      </button>

      {pages.map((p, i) =>
        p === "…" ? (
          <span key={`gap-${i}`} aria-hidden="true" className="w-6 text-center text-sm" style={{ color: "var(--muted-foreground)" }}>
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onChange(p)}
            aria-label={`Ir a la página ${p}`}
            aria-current={p === page ? "page" : undefined}
            className="min-w-9 h-9 px-2 rounded-lg border text-sm font-semibold transition-colors cursor-pointer"
            style={
              p === page
                ? { background: "var(--primary)", color: "var(--primary-foreground)", borderColor: "var(--primary)" }
                : { background: "var(--card)", color: "var(--muted-foreground)", borderColor: "var(--border)" }
            }
          >
            {p}
          </button>
        )
      )}

      <button
        onClick={() => onChange(page + 1)}
        disabled={page === pageCount}
        aria-label="Página siguiente"
        className="w-9 h-9 rounded-lg border text-sm font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center"
        style={{ background: "var(--card)", borderColor: "var(--border)", color: "var(--foreground)" }}
      >
        ›
      </button>
    </nav>
  );
}

// ── Helpers de numeración ───────────────────────────────────────────────────

/** Números libres para unidades: primero rellena huecos (1, 2, ...) y luego sigue del máximo. */
function nextFreeColumbarioNumbers(taken: number[], count: number): number[] {
  const takenSet = new Set(taken);
  const result: number[] = [];
  let n = 1;
  while (result.length < count) {
    if (!takenSet.has(n)) result.push(n);
    n++;
  }
  return result;
}

/** Comprime una lista de números en rangos: [1,3,4,5] → "1, 3–5" */
function formatNumberRanges(numbers: number[]): string {
  const sorted = [...numbers].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let prev = start;
  for (let i = 1; i <= sorted.length; i++) {
    const current = sorted[i];
    if (current !== prev + 1) {
      parts.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = current;
    }
    prev = current;
  }
  return parts.join(", ");
}

// ── Export tab ──────────────────────────────────────────────────────────────

interface ExportTabProps {
  units: Unit[];
  allUnits: Unit[];
  zones: Zone[];
  municipio: string;
  hasFilter: boolean;
}

function ExportTab({ units, allUnits, zones, municipio, hasFilter }: ExportTabProps) {
  const [scope, setScope] = useState<"filtered" | "all">("all");
  const exportUnits = scope === "filtered" ? units : allUnits;

  return (
    <div className="max-w-2xl">
      <h2 className="text-xl font-semibold mb-2" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>
        Exportar datos
      </h2>
      <p className="text-sm mb-8" style={{ color: "var(--muted-foreground)" }}>
        Genera una copia de seguridad o un documento imprimible del registro. Las exportaciones incluyen la columna de zona.
      </p>

      <div className="rounded-xl border p-5 mb-6" style={{ background: "var(--card)", borderColor: "var(--border)" }}>
        <p className="text-sm font-medium mb-3" style={{ color: "var(--foreground)" }}>Alcance de la exportación</p>
        <div className="flex flex-col gap-2">
          {([
            { value: "all", label: `Todo el registro (${allUnits.length} unidades)`, disabled: false },
          ] as const).map(({ value, label, disabled }) => (
            <label key={value} className="flex items-center gap-3 cursor-pointer" style={{ opacity: disabled ? 0.4 : 1 }}>
              <input
                type="radio"
                name="scope"
                value={value}
                checked={scope === value}
                onChange={() => setScope(value)}
                disabled={disabled}
                className="accent-[var(--primary)]"
              />
              <span className="text-sm" style={{ color: "var(--foreground)" }}>{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <button
          onClick={() => exportCSV(exportUnits, zones)}
          className="flex items-center gap-4 rounded-xl border p-5 text-left transition-all hover:shadow-md cursor-pointer"
          style={{ background: "var(--card)", borderColor: "var(--border)" }}
        >
          <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "var(--secondary)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--primary)" }}>
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
              <polyline points="14,2 14,8 20,8" />
              <line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10,9 9,9 8,9" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-sm mb-0.5" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>Exportar CSV</p>
            <p className="text-xs" style={{ color: "var(--muted-foreground)" }}>Tabla de datos, compatible con Excel</p>
          </div>
        </button>

        <button
          onClick={() => exportPDF(exportUnits, zones, municipio)}
          className="flex items-center gap-4 rounded-xl border p-5 text-left transition-all hover:shadow-md cursor-pointer"
          style={{ background: "var(--card)", borderColor: "var(--border)" }}
        >
          <div className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "rgba(45,106,79,0.12)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--accent)" }}>
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
              <polyline points="14,2 14,8 20,8" />
              <path d="M9 13h1a2 2 0 010 4H9v-4" /><path d="M13 13v4" /><path d="M17 13h-2v4" /><path d="M15 15h-2" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-sm mb-0.5" style={{ fontFamily: "var(--font-display)", color: "var(--foreground)" }}>Exportar PDF</p>
            <p className="text-xs" style={{ color: "var(--muted-foreground)" }}>Documento imprimible, apto para archivo</p>
          </div>
        </button>
      </div>
    </div>
  );
}

// ── Add columbarios form (zonas tab) ────────────────────────────────────────

interface AddColumbarioFormProps {
  takenNumbers: number[];
  busy: boolean;
  onAdd: (count: number) => void;
}

const MAX_COLUMBARIOS = 100;

function AddColumbarioForm({ takenNumbers, busy, onAdd }: AddColumbarioFormProps) {
  const [count, setCount] = useState(1);
  const safeCount = Math.min(Math.max(1, Math.floor(count) || 1), MAX_COLUMBARIOS);
  const numbers = nextFreeColumbarioNumbers(takenNumbers, safeCount);

  function step(delta: number) {
    setCount((prev) => Math.min(MAX_COLUMBARIOS, Math.max(1, (Math.floor(prev) || 1) + delta)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!busy) onAdd(safeCount);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border p-5"
      style={{ background: "var(--card)", borderColor: "var(--border)" }}
    >
      <div className="flex flex-col sm:flex-row sm:items-end gap-4">
        {/* Stepper de cantidad */}
        <div>
          <label
            htmlFor="columbarios-cantidad"
            className="block text-sm font-medium mb-2"
            style={{ color: "var(--foreground)" }}
          >
            ¿Cuántos columbarios nuevos?
          </label>
          <div className="inline-flex items-center rounded-lg border overflow-hidden" style={{ borderColor: "var(--border)", background: "var(--background)" }}>
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={safeCount <= 1 || busy}
              aria-label="Un columbario menos"
              className="w-11 h-11 flex items-center justify-center text-xl font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              style={{ color: "var(--foreground)" }}
            >
              −
            </button>
            <input
              id="columbarios-cantidad"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_COLUMBARIOS}
              value={count}
              onChange={(e) => setCount(e.target.value === "" ? NaN : parseInt(e.target.value, 10))}
              onBlur={() => setCount(safeCount)}
              disabled={busy}
              aria-describedby="columbarios-preview"
              className="w-16 h-11 text-center text-base font-bold border-x outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              style={{
                background: "var(--background)",
                borderColor: "var(--border)",
                color: "var(--foreground)",
                fontFamily: "var(--font-mono)",
              }}
            />
            <button
              type="button"
              onClick={() => step(1)}
              disabled={safeCount >= MAX_COLUMBARIOS || busy}
              aria-label="Un columbario más"
              className="w-11 h-11 flex items-center justify-center text-xl font-bold transition-colors hover:bg-[var(--muted)] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
              style={{ color: "var(--foreground)" }}
            >
              +
            </button>
          </div>
        </div>

        {/* Botón */}
        <button
          type="submit"
          disabled={busy}
          className="sm:ml-auto px-5 py-2.5 h-11 rounded-lg text-sm font-semibold transition-opacity disabled:opacity-50 cursor-pointer whitespace-nowrap"
          style={{ background: "var(--primary)", color: "var(--primary-foreground)" }}
        >
          {busy ? "Creando..." : `+ Crear ${safeCount} ${safeCount === 1 ? "columbario" : "columbarios"}`}
        </button>
      </div>

      {/* Vista previa en vivo (anunciada a lectores de pantalla) */}
      <p
        id="columbarios-preview"
        aria-live="polite"
        className="mt-4 text-xs px-3 py-2.5 rounded-lg"
        style={{ background: "var(--muted)", color: "var(--muted-foreground)", fontFamily: "var(--font-mono)" }}
      >
        {safeCount === 1 ? (
          <>Se creará el columbario N.º {numbers[0]} con 4 posiciones vacías.</>
        ) : (
          <>
            Se crearán {safeCount} columbarios: N.º {formatNumberRanges(numbers)} ({safeCount * 4}{" "}
            posiciones nuevas). Se rellenan primero los números libres.
          </>
        )}
      </p>
    </form>
  );
}
