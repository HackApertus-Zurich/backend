import { decisions } from "./historical";
import judgments from "./judgments.json";
export type Lang = "de" | "fr";

export interface JudgmentParagraph {
  id: string; // e.g. "E. 3.2"
  heading?: string;
  text: string;
}

export interface CaseRecord {
  id: string;
  sourceTitle?: string;
  sourceLanguage?: string;
  title: string;
  decisionDate?: string; // ISO
  publicationDate?: string; // ISO
  url?: string;
  relevance?: { score?: number; demoScore: boolean; explanation: string };
  judgment?: JudgmentParagraph[]; // undefined = link only
  summaries: Record<Lang, string[]>;
  sources: Record<Lang, string[][]>; // per summary paragraph: judgment paragraph ids
  demoSuggestion?: Partial<Record<Lang, { paragraph: number; text: string; sources: string[] }>>;
  status?: "awaiting";
}

const sectionHeading =
  /^(Sachverhalt|Erwägungen|Faits|Considérant en droit|Fatti|Diritto|Demnach erkennt das Bundesgericht|Par ces motifs, le Tribunal fédéral prononce|Per questi motivi, il Tribunale federale pronuncia)\s*[:.]?$/i;
const originals: Record<string, { url: string; paragraphs: string[] }> = judgments;
const priority = ["8C_72/2025", "8C_311/2025", "8C_508/2025", "8C_172/2025"];
const rank = (id: string) => (priority.includes(id) ? priority.indexOf(id) : priority.length);

export const CASES: CaseRecord[] = [...decisions]
  .sort(
    (a, b) =>
      b.score - a.score ||
      rank(a.id) - rank(b.id) ||
      a.id.localeCompare(b.id, "en", { numeric: true }),
  )
  .map((c) => {
    const source = originals[c.id];
    const sourceLanguage = source ? new URL(source.url).searchParams.get("lang") : null;
    return {
      id: c.id,
      title: c.title,
      ...(c.sourceTitle ? { sourceTitle: c.sourceTitle } : {}),
      ...(c.url ? { url: c.url } : {}),
      ...(c.decisionDate ? { decisionDate: c.decisionDate } : {}),
      ...(c.publicationDate ? { publicationDate: c.publicationDate } : {}),
      ...(sourceLanguage ? { sourceLanguage } : {}),
      ...(source
        ? {
            judgment: source.paragraphs.map((text, index) => ({
              id: String(index + 1),
              text,
              ...(sectionHeading.test(text) ? { heading: text } : {}),
            })),
          }
        : {}),
      relevance: { score: c.score, explanation: c.reason, demoScore: true },
      summaries: { de: c.de, fr: c.fr },
      sources: { de: [], fr: [] },
    };
  });
