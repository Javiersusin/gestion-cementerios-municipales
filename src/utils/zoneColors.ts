import type { ZoneColorKey } from "../types";

export function zoneVar(colorKey: ZoneColorKey, variant: "text" | "bg" | "border"): string {
  const suffix = variant === "text" ? "" : `-${variant}`;
  return `var(--zone-${colorKey}${suffix})`;
}
