import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/team/api";

afterEach(() => vi.unstubAllGlobals());

function respondWith(data: unknown) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(data)),
  );
}

it("retains genuine scores, including zero, and hides offline estimates", async () => {
  respondWith([
    { case_id: "8C_1/2025", score: 0, tier: "low", reason: "A real reason." },
    {
      case_id: "8C_2/2025",
      score: 85,
      tier: "high",
      reason: "Offline-Schätzung (kein Modell): Stichworte Suva.",
    },
  ]);

  const rows = await api.get("/api/rulings");
  expect(rows[0]).toMatchObject({ score: 0, tier: "low", reason: "A real reason." });
  expect(rows[1]).toMatchObject({ score: null, tier: null, reason: null });
});

it("hides offline drafts without losing a genuine summary in the other language", async () => {
  respondWith({
    ruling: { case_id: "8C_1/2025" },
    summary: { summary_de: "[Offline-Entwurf DE] Beispiel", summary_fr: "Résumé réel." },
  });

  const detail = await api.get("/api/rulings/8C_1/2025");
  expect(detail.summary).toMatchObject({ summary_de: null, summary_fr: "Résumé réel." });
});
