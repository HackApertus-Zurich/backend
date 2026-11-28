import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RelevancePanel } from "@/components/RelevancePanel";

// render in the language a test asks for (the app default is German)
const ui = vi.hoisted(() => ({ language: "en" as "en" | "de" | "fr" }));
vi.mock("@/lib/ui-language", () => ({
  useUiLanguage: () => ({ language: ui.language, setLanguage: () => {}, t: (m: string) => m }),
}));
import {
  foundKeywords,
  keyFacts,
  legalIssues,
  roundParts,
  ruleChecks,
  scoringStages,
} from "@/lib/relevance-explain";

// Stored triage row of 8C_317/2026 as /api/rulings/8C_317/2026 returns it
const triage = {
  score: 87.5,
  tier: "high",
  reason: "Das Urteil betrifft die Unfallkausalität eines erneuten Unfalls …",
  topics: ["Unfallkausalität", "Beweiswert versicherungsinterner Gutachten", "Fallabschluss"],
  quotes: [
    { passage: "Die Vorinstanz mass der Beurteilung volle Beweiskraft bei", consideration: "4.1" },
  ],
  llm_score: 85,
  prefilter_pass: 1,
  features: {
    chamber: "8C",
    suva_party: true,
    uvg_articles: 1,
    field_hit: true,
    iv_field: false,
    procedural: false,
    keyword_score: 74,
    negative_score: 0,
    top_keywords: [
      "unfall",
      "suva",
      "unfallversicherung",
      "unfallkausal",
      "schweizerische unfallversicherungsanstalt",
      "uvg",
      "status quo sine",
      "taggeld",
    ],
    feature_score: 89,
    sim_score: 100,
    similarity: 127.36,
    llm_overall: 85,
    topic_fit: 95,
    guidance: 75,
  },
};
const explain = {
  weights: { llm: 0.65, features: 0.25, similarity: 0.1 },
  thresholds: { high: 64, moderate: 45 },
  confidence: { value: 98, label: "high", agreement: 0.96, margin: 23.5, flags: [], edge: false },
};

describe("relevance explanation", () => {
  beforeEach(() => {
    ui.language = "en";
  });

  it("shows each keyword idea once", () => {
    expect(foundKeywords(triage.features.top_keywords)).toEqual([
      "suva",
      "unfallversicherung",
      "unfallkausal",
      "uvg",
      "status quo sine",
      "taggeld",
    ]);
  });

  it("rounds stage points so they add up to the shown score", () => {
    const parts = roundParts([22.25, 55.25, 10], 87.5);
    expect(parts.reduce((a, b) => a + b, 0)).toBeCloseTo(87.5, 5);
    expect(roundParts([33.34, 33.33, 33.33], 100)).toEqual([33.4, 33.3, 33.3]);
    const stages = scoringStages(triage, explain);
    expect(stages.reduce((sum, s) => sum + (s.points ?? 0), 0)).toBeCloseTo(87.5, 5);
  });

  it("summarises the strongest signals as key facts", () => {
    expect(keyFacts(triage).map((f) => f.label)).toEqual([
      "Suva is a party",
      "Accident insurance",
      "Chamber 8C",
      "1 UVG/UVV citation",
      "Settled practice applied",
      "Like past Suva selections",
    ]);
  });

  it("mirrors the backend rule points (prefilter.feature_score = 89)", () => {
    const total = ruleChecks(triage.features).reduce((sum, c) => sum + (c.points ?? 0), 0);
    expect(total).toBe(89);
  });

  it("adds up the stages like triage.combine", () => {
    const stages = scoringStages(triage, explain);
    expect(stages.map((s) => s.key)).toEqual(["rules", "model", "sim"]);
    expect(stages.reduce((sum, s) => sum + (s.points ?? 0), 0)).toBeCloseTo(87.5, 1);
  });

  it("caps rulings that failed the pre-filter at 20 points", () => {
    const stages = scoringStages({ ...triage, prefilter_pass: 0, llm_score: null }, explain);
    expect(stages).toHaveLength(1);
    expect(stages[0]?.points).toBe(20);
  });

  it("puts the legal issues before the explanation and the audit trail last", () => {
    const html = renderToStaticMarkup(
      <RelevancePanel triage={triage} explain={explain} onShowPassage={() => {}} />,
    );
    const at = (text: string) => {
      const i = html.indexOf(text);
      expect(i, text).toBeGreaterThan(-1);
      return i;
    };
    const order = [
      at("Highly relevant"),
      at("Key legal issues"),
      at("Beweiswert versicherungsinterner Gutachten"),
      at("Suva is a party"),
      at("Why it matters for Suva"),
      at("Decisive passages"),
      at("Consideration 4.1"),
      at("How the system decided"),
      at("Pre-filter"),
      at(">unfallkausal</mark>"),
      at("Applies settled principles to a typical case"),
      at("Very close to rulings Suva has summarised before"),
      at("Confidence 98/100"),
    ];
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toContain("Show in judgment");
  });

  it("explains an unscored ruling instead of showing an empty panel", () => {
    expect(renderToStaticMarkup(<RelevancePanel triage={{ score: null }} />)).toContain(
      "not been scored yet",
    );
  });

  it("explains every number with the real calculation", () => {
    const html = renderToStaticMarkup(
      <RelevancePanel triage={{ ...triage, model: "apertus-v1-5-8b" }} explain={explain} />,
    );
    expect(html).toContain("How is this calculated?");
    expect(html).toContain("Score = 0.65 × Apertus + 0.25 × rule checks + 0.1 × similarity");
    expect(html).toContain("30 + 20 + 10 + 4 + 25 = <b>89</b> of 100");
    expect(html).toContain("(85 + 95 + 75) / 3 = <b>85</b>");
    expect(html).toContain("min(100, 127.4 × 4) = <b>100</b>");
    expect(html).toContain("1 − |85 − 89| / 100 = 96 %");
    expect(html).toContain("min(1, 23.5 / 12) = 100 %");
    expect(html).toContain("(96 % + 100 %) / 2 = <b>98</b>");
    expect(html).toContain("Here: decided by chamber 8C.");
  });

  it("drops topics that only repeat a key fact", () => {
    const topics = [
      "Listenverletzung (Art. 6 Abs. 2 UVG), Entlastungsbeweis",
      "Suva als Partei",
      "Untersuchungsgrundsatz (Art. 43 ATSG)",
      "Unfallversicherung",
      "La Suva comme partie",
    ];
    expect(legalIssues(topics, { suva_party: true, field_hit: true })).toEqual([
      "Listenverletzung (Art. 6 Abs. 2 UVG), Entlastungsbeweis",
      "Untersuchungsgrundsatz (Art. 43 ATSG)",
    ]);
    // without the matching key fact the topic stays
    expect(legalIssues(["Suva als Partei"], { suva_party: false })).toEqual(["Suva als Partei"]);
  });

  it("keeps screen-reader labels out of copied text", () => {
    const html = renderToStaticMarkup(<RelevancePanel triage={triage} explain={explain} />);
    expect(html).not.toContain("sr-only");
    expect(html).toContain('role="img" aria-label="Yes"');
  });

  it("gives the key facts hover hints and says other insurers count too", () => {
    const facts = keyFacts(triage);
    expect(facts.every((f) => f.hint)).toBe(true);
    expect(facts[0]?.hint).toContain("not required");
    const html = renderToStaticMarkup(<RelevancePanel triage={triage} explain={explain} />);
    expect(html).toContain("Not only Suva cases.");
    expect(html).toContain("More than half of the rulings Suva selected");
  });

  it("follows the interface language (German)", () => {
    ui.language = "de";
    const html = renderToStaticMarkup(<RelevancePanel triage={triage} explain={explain} />);
    expect(html).toContain("Relevanz für die Suva");
    expect(html).toContain("Hoch relevant");
    expect(html).toContain("Zentrale Rechtsfragen");
    expect(html).toContain("Suva ist Partei");
    expect(html).toContain("Wie das System entschieden hat");
    expect(html).toContain("Wie wird das berechnet?");
    expect(html).toContain("Nicht nur Suva-Fälle.");
    expect(html).toContain("(85 + 95 + 75) / 3 = <b>85</b>");
    expect(html).not.toContain("How is this calculated?");
  });

  it("follows the interface language (French) and shows the French reason", () => {
    ui.language = "fr";
    const html = renderToStaticMarkup(
      <RelevancePanel
        triage={{ ...triage, features: { ...triage.features, reason_fr: "Raison en français." } }}
        explain={explain}
      />,
    );
    expect(html).toContain("Pertinence pour la Suva");
    expect(html).toContain("Très pertinent");
    expect(html).toContain("La Suva est partie");
    expect(html).toContain("Comment est-ce calculé ?");
    expect(html).toContain("Raison en français.");
  });
});
