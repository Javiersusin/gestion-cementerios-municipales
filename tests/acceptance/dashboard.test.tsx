import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Zone } from "@/types";
import { unitsFixture, zonesFixture } from "../helpers/fixtures";

// La capa de datos se simula: estas pruebas validan los flujos de interfaz
// (aceptación de UI), no la red ni Supabase.
const mocks = vi.hoisted(() => ({
  fetchZones: vi.fn(),
  fetchUnits: vi.fn(),
  saveSlot: vi.fn(),
  clearSlot: vi.fn(),
  updateZone: vi.fn(),
  createZone: vi.fn(),
  createUnit: vi.fn(),
  createColumbariosAt: vi.fn(),
  setUnitLabel: vi.fn(),
  addFifthSlot: vi.fn(),
  deleteSlotsIfFree: vi.fn(),
  deleteUnitIfFree: vi.fn(),
  ajustarNichosZona: vi.fn(),
}));

vi.mock("@/services/cementerio", () => mocks);
vi.mock("@/utils/export", () => ({ exportCSV: vi.fn(), exportPDF: vi.fn() }));

import Dashboard from "@/components/Dashboard";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchZones.mockResolvedValue(zonesFixture);
  mocks.fetchUnits.mockResolvedValue(unitsFixture);
  // Como la RPC real: devuelve lo que acaba de quedar guardado en la BD.
  mocks.saveSlot.mockImplementation(
    (_id: string, values: { name: string | null; date: string | null; notes: string | null }) =>
      Promise.resolve({
        estado: "ok",
        posicion: { ...values, updatedAt: "2024-01-01T12:00:00.000000+00:00" },
      })
  );
  mocks.clearSlot.mockResolvedValue({
    estado: "ok",
    posicion: { name: null, date: null, notes: null, updatedAt: "2024-01-01T12:00:00.000000+00:00" },
  });
  mocks.createZone.mockImplementation((name: string, color: string) =>
    Promise.resolve({ id: "z3", name, colorKey: color as Zone["colorKey"] })
  );
});

async function renderDashboard() {
  render(<Dashboard darkMode={false} municipio="Ansó" onLogout={vi.fn()} />);
  await screen.findByText("Total posiciones");
}

describe("Aceptación · flujos principales del panel", () => {
  it("A-01 · muestra estadísticas, zonas y ocupantes", async () => {
    await renderDashboard();

    const statsBar = screen.getByText("Total posiciones").closest(".grid")!;
    expect(within(statsBar).getByText("12")).toBeInTheDocument();

    const occupiedCard = within(statsBar).getByText("Ocupadas").closest("div")!;
    expect(within(occupiedCard).getByText("1")).toBeInTheDocument();

    const freeCard = within(statsBar).getByText("Libres").closest("div")!;
    expect(within(freeCard).getByText("11")).toBeInTheDocument();

    expect(screen.getAllByText("Patio Norte").length).toBeGreaterThan(0);
    expect(screen.getByText("José Ñandú")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 3 de 3 unidades")).toBeInTheDocument();
  });

  it("A-02 · la búsqueda filtra y muestra el estado vacío", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await user.type(
      screen.getByPlaceholderText("Buscar por nombre, número, zona, fecha..."),
      "no-existe"
    );

    expect(screen.getByText("Sin resultados")).toBeInTheDocument();
    expect(screen.getByText("Mostrando 0 de 3 unidades")).toBeInTheDocument();
  });

  it("A-03 · ocupa una posición libre y la tarjeta se actualiza", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await user.click(screen.getAllByTitle("Arriba Izquierda — Libre")[0]);

    await user.type(screen.getByPlaceholderText("Nombre completo..."), "Persona QA");
    await user.click(screen.getByRole("button", { name: "Guardar" }));

    expect(mocks.saveSlot).toHaveBeenCalledWith(
      "c1-1",
      {
        name: "Persona QA",
        date: null,
        notes: null,
      },
      // Marca leída al abrir la ficha: es la que viaja para detectar conflictos.
      "2024-01-01T10:00:00.000000+00:00"
    );
    expect(await screen.findByText("Persona QA")).toBeInTheDocument();
    expect(screen.getByText("Cambios guardados correctamente")).toBeInTheDocument();
  });

  it("A-04 · crea una zona desde la pestaña de gestión", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await user.click(screen.getByRole("button", { name: "Gestionar zonas" }));
    await user.type(
      screen.getByPlaceholderText("Nombre de la zona (ej. Patio Norte)"),
      "Patio QA"
    );
    await user.click(screen.getByRole("button", { name: "Crear zona" }));

    expect(mocks.createZone).toHaveBeenCalledWith("Patio QA", expect.any(String));
    expect(await screen.findByText('Zona "Patio QA" creada')).toBeInTheDocument();
  });

  it("A-05 · si otro usuario guardó antes, no sobrescribe y avisa", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    await user.click(screen.getAllByTitle("Arriba Izquierda — Libre")[0]);
    await user.type(screen.getByPlaceholderText("Nombre completo..."), "Persona QA");

    // Mientras se editaba, otro usuario guardó esa posición.
    mocks.saveSlot.mockResolvedValue({
      estado: "conflicto",
      posicion: {
        name: "Otro Usuario",
        date: null,
        notes: null,
        updatedAt: "2024-01-01T11:00:00.000000+00:00",
      },
    });

    await user.click(screen.getByRole("button", { name: "Guardar" }));

    // Aviso persistente dentro de la ficha y valores actuales de la BD.
    expect(await screen.findByRole("alert")).toHaveTextContent(/modificado por otro usuario/);
    expect(screen.getByPlaceholderText("Nombre completo...")).toHaveValue("Otro Usuario");
    expect(mocks.saveSlot).toHaveBeenCalledWith(
      "c1-1",
      { name: "Persona QA", date: null, notes: null },
      "2024-01-01T10:00:00.000000+00:00"
    );
    expect(screen.queryByText("Cambios guardados correctamente")).not.toBeInTheDocument();
  });

  it("A-06 · no deja eliminar una unidad con posiciones ocupadas", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    // "José Ñandú" ocupa la primera posición del nicho N.º 1 de Patio Norte.
    await user.click(screen.getAllByLabelText("Eliminar nicho 1")[0]);

    expect(await screen.findByText(/tiene posiciones ocupadas/)).toBeInTheDocument();
    expect(mocks.deleteUnitIfFree).not.toHaveBeenCalled();
  });

  it("A-07 · el ajuste de nichos de una zona pasa por la RPC", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    mocks.ajustarNichosZona.mockResolvedValue({
      antes: 1,
      despues: 2,
      creados: 1,
      borrados: 0,
      bloqueado_en: null,
    });

    await user.click(screen.getByRole("button", { name: "Gestionar zonas" }));
    await user.click(screen.getByRole("button", { name: "Añadir un nicho a Patio Norte" }));

    expect(mocks.ajustarNichosZona).toHaveBeenCalledWith("z1", 2);
    expect(mocks.fetchUnits).toHaveBeenCalled();
    expect(await screen.findByText("1 nicho añadido a Patio Norte")).toBeInTheDocument();
  });

  it("A-08 · si la RPC informa de un nicho ocupado, se avisa y no se reduce", async () => {
    const user = userEvent.setup();
    await renderDashboard();

    mocks.ajustarNichosZona.mockResolvedValue({
      antes: 1,
      despues: 1,
      creados: 0,
      borrados: 0,
      bloqueado_en: 1,
    });

    await user.click(screen.getByRole("button", { name: "Gestionar zonas" }));
    await user.click(screen.getByRole("button", { name: "Quitar un nicho de Patio Norte" }));

    expect(mocks.ajustarNichosZona).toHaveBeenCalledWith("z1", 0);
    expect(
      await screen.findByText("No se puede reducir: el nicho 1 de Patio Norte está ocupado")
    ).toBeInTheDocument();
  });
});
