import { describe, expect, it } from "vitest";
import { matches, segmentSentences } from "@/lib/evidence";

describe("summary sentence tracing", () => {
  it("keeps German dates within their sentence", () => {
    const first = "Die Verfügung vom 25. Januar 2023 blieb bestehen. ";
    expect(segmentSentences(first + "Die Klage wurde abgewiesen.", "de")).toEqual([
      { segment: first, index: 0 },
      { segment: "Die Klage wurde abgewiesen.", index: first.length },
    ]);
  });

  it("locates a verbatim sentence at its original offset even with few matching words", () => {
    const text = "Das war unklar. Die Klage wird abgewiesen.";
    const quote = "Die Klage wird abgewiesen.";
    expect(matches(quote, [text], false, "de", true)).toEqual([
      { index: 0, quote, offset: text.indexOf(quote) },
    ]);
  });

  it("returns the German source wording for a matching French summary", () => {
    const quote = "Die Meniskusläsion am Knie ist auf Abnützung zurückzuführen.";
    const text = `Das Gericht entschied. ${quote}`;
    const result = matches(
      "La lésion du ménisque au genou est due à l’usure.",
      [text],
      true,
      "de",
      true,
    );
    expect(result[0]).toEqual({ index: 0, quote, offset: text.indexOf(quote) });
    expect(matches("Le contrat a été résilié.", [text], true, "de", true)).toEqual([]);
  });
});

describe("segmentSentences legal abbreviations", () => {
  it("keeps Art. 4 ATSG and consid. numbers in one sentence", () => {
    const de = segmentSentences(
      "Kein Unfall im Sinne von Art. 4 ATSG liegt vor. Es erwog Folgendes.",
      "de",
    );
    expect(de.map((s) => s.segment.trim())).toEqual([
      "Kein Unfall im Sinne von Art. 4 ATSG liegt vor.",
      "Es erwog Folgendes.",
    ]);
    const fr = segmentSentences(
      "Selon l'art. 6 al. 1 LAA, la Suva verse des prestations. Le recours est rejeté.",
      "fr",
    );
    expect(fr).toHaveLength(2);
  });
});
