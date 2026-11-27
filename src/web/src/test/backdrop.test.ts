import { statSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { backdrops, defaultBackdrop } from "@/lib/backdrops";
import { parseStoredBackdrop } from "@/lib/use-backdrop";

describe("Backdrop choice", () => {
  it("opens on the faint legal watermark", () => {
    expect(defaultBackdrop).toBe("watermark");
    expect(parseStoredBackdrop(null)).toBe("watermark");
  });

  it("keeps a backdrop the user picked", () => {
    expect(parseStoredBackdrop("library")).toBe("library");
    expect(parseStoredBackdrop("platform")).toBe("platform");
  });

  it("falls back to the default when the stored value is not a backdrop", () => {
    expect(parseStoredBackdrop("sunset")).toBe(defaultBackdrop);
    expect(parseStoredBackdrop("")).toBe(defaultBackdrop);
  });

  it("offers each backdrop with a served image", () => {
    expect(backdrops.map((b) => b.id)).toEqual(["watermark", "platform", "library"]);
    for (const b of backdrops) {
      expect(b.url).toMatch(/^\/backgrounds\/[a-z-]+\.(jpg|png)$/);
      expect(statSync(`public${b.url}`).size).toBeGreaterThan(0);
    }
  });
});
