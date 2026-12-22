import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Unit, Zone } from "../types";

interface Row {
  zone: string;
  unitType: string;
  unitNumber: number;
  position: string;
  name: string;
  date: string;
  notes: string;
  label: string;
}

function buildRows(units: Unit[], zones: Zone[]): Row[] {
  const zoneMap = Object.fromEntries(zones.map((z) => [z.id, z.name]));
  const rows: Row[] = [];
  for (const unit of units) {
    for (const slot of unit.slots) {
      rows.push({
        zone: unit.zoneId ? (zoneMap[unit.zoneId] ?? unit.zoneId) : "General",
        unitType: unit.type,
        unitNumber: unit.number,
        position: slot.position,
        name: slot.name ?? "",
        date: slot.date ?? "",
        notes: slot.notes ?? "",
        label: unit.label ?? "",
      });
    }
  }
  return rows;
}

export function exportCSV(units: Unit[], zones: Zone[], filename = "cementerio-export.csv") {
  const rows = buildRows(units, zones);
  const header = ["Zona", "Tipo", "Número", "Posición", "Nombre", "Fecha", "Observaciones", "Comentario"];
  const lines = [
    header.join(";"),
    ...rows.map((r) =>
      [r.zone, r.unitType, r.unitNumber, r.position, r.name, r.date, r.notes, r.label]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(";")
    ),
  ];
  const blob = new Blob(["﻿" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportPDF(units: Unit[], zones: Zone[], municipio: string, filename = "cementerio-export.pdf") {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(`${municipio} — Registro de Columbarios y Nichos`, 14, 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Exportado el ${new Date().toLocaleDateString("es-ES")}`, 14, 23);

  const rows = buildRows(units, zones).filter((r) => r.name);
  const tableData = rows.map((r) => [
    r.zone,
    r.unitType,
    String(r.unitNumber),
    r.position,
    r.name,
    r.date ? new Date(r.date).toLocaleDateString("es-ES") : "",
    r.notes,
    r.label,
  ]);

  autoTable(doc, {
    startY: 28,
    head: [["Zona", "Tipo", "Nº", "Posición", "Nombre", "Fecha", "Observaciones", "Comentario"]],
    body: tableData,
    styles: { fontSize: 8, cellPadding: 3 },
    headStyles: { fillColor: [29, 77, 138], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [244, 243, 240] },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 22 },
      2: { cellWidth: 10 },
      3: { cellWidth: 30 },
      4: { cellWidth: 50 },
      5: { cellWidth: 22 },
      6: { cellWidth: "auto" },
      7: { cellWidth: "auto" },
    },
  });

  doc.save(filename);
}
