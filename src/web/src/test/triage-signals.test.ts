import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { uiMessages } from "@/lib/ui-messages";

// Triage row badges use the lowercase scoring_signals keys; they must map to translated labels.
describe("triage signal badges", () => {
  const source = readFileSync("src/team/views/Triage.jsx", "utf8");

  it("maps every scoring signal to a label with DE and FR text", () => {
    for (const label of ["Model", "Rules", "Similarity", "Keywords found"]) {
      expect(source).toContain(`"${label}"`);
      expect(uiMessages[label]?.de, label).toBeTruthy();
      expect(uiMessages[label]?.fr, label).toBeTruthy();
    }
    expect(source).toContain("SIGNAL_LABELS[label] ?? label");
  });
});
