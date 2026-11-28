import { describe, it, expect } from "vitest";
import { CASES } from "@/data/cases";
import { applySuggestion, editParagraph, initialCaseState, markReviewed, statusLabel, undoSuggestion } from "@/lib/notebook";

const c = CASES[0]!;
describe("notebook rules", () => {
  it("review status is specific to one language", () => {
    const s = markReviewed(initialCaseState(c), "de");
    expect(s.drafts.de.reviewed).toBe(true);
    expect(s.drafts.fr.reviewed).toBe(false);
  });
  it("editing after review returns to Edited by you", () => {
    const s = editParagraph(markReviewed(initialCaseState(c), "de"), "de", 0, "x");
    expect(statusLabel(s.drafts.de)).toBe("Edited by you");
  });
  it("apply changes only the selected paragraph and undo restores it", () => {
    const base = initialCaseState(c);
    const { state, undo } = applySuggestion(base, "de", 1, "NEW");
    expect(state.drafts.de.paragraphs).toEqual(
      base.drafts.de.paragraphs.map((paragraph, index) => (index === 1 ? "NEW" : paragraph)),
    );
    expect(state.drafts.fr).toEqual(base.drafts.fr);
    expect(undoSuggestion(state, undo).drafts.de.paragraphs).toEqual(base.drafts.de.paragraphs);
  });
});
