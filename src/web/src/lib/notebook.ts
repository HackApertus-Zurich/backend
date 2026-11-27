import type { CaseRecord, Lang } from "@/data/cases";

import type { Passage } from "./evidence";

export type Author = "reference" | "apertus" | "you";
export interface Draft {
  paragraphs: string[];
  author: Author;
  reviewed: boolean;
  evidence?: Record<number, Passage[]>;
}
export interface CaseState {
  drafts: Record<Lang, Draft>;
  notes: string;
}
export interface UndoEntry {
  lang: Lang;
  index: number;
  previous: string;
}

export function initialCaseState(c: CaseRecord): CaseState {
  return {
    drafts: {
      de: { paragraphs: [...c.summaries.de], author: "reference", reviewed: false },
      fr: { paragraphs: [...c.summaries.fr], author: "reference", reviewed: false },
    },
    notes: "",
  };
}

export function editParagraph(s: CaseState, lang: Lang, index: number, text: string): CaseState {
  const d = s.drafts[lang];
  const paragraphs = d.paragraphs.map((p, i) => (i === index ? text : p));
  return {
    ...s,
    drafts: { ...s.drafts, [lang]: { ...d, paragraphs, author: "you", reviewed: false } },
  };
}

export function applySuggestion(
  s: CaseState,
  lang: Lang,
  index: number,
  text: string,
): { state: CaseState; undo: UndoEntry } {
  const previous = s.drafts[lang].paragraphs[index] ?? "";
  return { state: editParagraph(s, lang, index, text), undo: { lang, index, previous } };
}

export function undoSuggestion(s: CaseState, u: UndoEntry): CaseState {
  return editParagraph(s, u.lang, u.index, u.previous);
}

export function markReviewed(s: CaseState, lang: Lang): CaseState {
  return { ...s, drafts: { ...s.drafts, [lang]: { ...s.drafts[lang], reviewed: true } } };
}

export function statusLabel(d: Draft): string {
  if (d.reviewed) return "Reviewed";
  if (d.author === "you") return "Edited by you";
  if (d.author === "apertus") return "Apertus draft";
  return "Suva reference";
}
