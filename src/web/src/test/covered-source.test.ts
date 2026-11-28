import { expect, it } from "vitest";
import { coveredSourcePassages } from "@/lib/evidence";

it("identifies the original offsets of sentences already present in either summary", () => {
  const french = "Le recours est rejeté.";
  const german = "Der Anspruch besteht weiterhin.";
  const original = [`Une condition supplémentaire s’applique. ${french}`, german];
  expect(
    coveredSourcePassages(original, "fr", {
      de: ["Der Anspruch besteht weiterhin!"],
      fr: ["Le recours est rejeté"],
    }),
  ).toEqual([
    { index: 0, quote: french, offset: original[0]?.indexOf(french) },
    { index: 1, quote: german, offset: 0 },
  ]);
});
