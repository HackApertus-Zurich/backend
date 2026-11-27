import type { CaseRecord } from "@/data/cases";
import { api } from "@/team/api";

export type Excerpt = { before: string; match: string; after: string };
type ApiHit = { case_id: string; title: string | null; excerpt: Excerpt | null };
const fold = (text: string) => text.toLocaleLowerCase().replaceAll("ß", "ss");

function localExcerpt(fields: string[], terms: string[]) {
  for (const field of fields) {
    const text = field.replace(/\s+/g, " ").trim();
    for (const term of terms) {
      const position = fold(text).indexOf(term);
      if (position < 0) continue;
      // Match offsets in the displayed text, including characters that expand when folded.
      const characters = Array.from(text);
      let offset = 0;
      let start = 0;
      let end = 0;
      for (const character of characters) {
        if (offset < position) start += character.length;
        if (offset < position + term.length) end += character.length;
        else break;
        offset += fold(character).length;
      }
      return {
        before: (start > 48 ? "…" : "") + text.slice(Math.max(0, start - 48), start),
        match: text.slice(start, end),
        after: text.slice(end, end + 72) + (end + 72 < text.length ? "…" : ""),
      };
    }
  }
  return null;
}

export type JudgmentHit = {
  id: string;
  title: string | null;
  excerpt: Excerpt | null;
  team: boolean;
};
export type SearchPage = { hits: JudgmentHit[]; total: number };

export async function searchTeamJudgments(
  query: string,
  limit: number,
  offset: number,
  signal: AbortSignal,
): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) });
  const { hits, total }: { hits: ApiHit[]; total: number } = await api.get(
    `/api/search?${params}`,
    signal,
  );
  return {
    total,
    hits: hits.map((hit) => ({
      id: hit.case_id,
      title: hit.title,
      excerpt: hit.excerpt,
      team: true,
    })),
  };
}

export function findHistoricalJudgments(cases: CaseRecord[], query: string): JudgmentHit[] {
  if (query.trim().length < 2) return [];
  const terms = fold(query.trim()).split(/\s+/);
  return cases.flatMap((c) => {
    const fields = [
      ...(c.judgment ?? []).map(({ text }) => text),
      ...c.summaries.de,
      ...c.summaries.fr,
      c.title,
      c.sourceTitle ?? "",
      c.id,
    ];
    const corpus = fold(fields.join(" "));
    if (!terms.every((term) => corpus.includes(term))) return [];
    return [
      {
        id: c.id,
        title: c.title,
        team: false,
        excerpt: localExcerpt(fields, [terms.join(" "), ...terms]),
      },
    ];
  });
}
