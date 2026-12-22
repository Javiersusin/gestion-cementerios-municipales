// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ZONE_COLOR_KEYS } from "@/types";
import { zoneVar } from "@/utils/zoneColors";

describe("zoneColors", () => {
  it("genera variables CSS estables para texto, fondo y borde", () => {
    expect(zoneVar("emerald", "text")).toBe("var(--zone-emerald)");
    expect(zoneVar("rose", "bg")).toBe("var(--zone-rose-bg)");
    expect(zoneVar("blue", "border")).toBe("var(--zone-blue-border)");
  });

  it("mantiene las seis claves de color declaradas en el dominio", () => {
    expect(ZONE_COLOR_KEYS).toEqual(["blue", "emerald", "amber", "violet", "rose", "teal"]);
  });
});
