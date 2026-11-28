import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ScoreExplain } from "@/team/explain";

const calculation = {
  score: 85.8,
  prefilter_pass: false,
  parts: [{ key: "rules", label: "Rules", value: 0, weight: 1, points: 0 }],
  thresholds: { high: 64, moderate: 45 },
  confidence: { flags: [] },
};

describe("score calculation", () => {
  it("shows the recorded total when scoring inputs are missing", () => {
    const html = renderToStaticMarkup(
      <ScoreExplain x={calculation} score={85.8} signals={{ rules: null }} prefilterPass={null} />,
    );
    expect(html).toContain("85.8/100");
    expect(html).toContain("Calculation details are unavailable");
    expect(html).not.toContain("<table");
  });

  it("keeps a genuine zero when the scoring inputs were recorded", () => {
    const html = renderToStaticMarkup(
      <ScoreExplain
        x={{ ...calculation, score: 0 }}
        score={0}
        signals={{ rules: 0 }}
        prefilterPass={0}
      />,
    );
    expect(html).toContain("<table");
    expect(html).toContain("Total score");
    expect(html).toContain("0.0");
  });
});
