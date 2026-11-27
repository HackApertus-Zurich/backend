import type { CaseRecord, Lang } from "@/data/cases";

export interface Suggestion {
  text: string;
  sources: string[];
  demo: boolean;
}

const API = import.meta.env["VITE_APERTUS_URL"] as string | undefined;
export const apertusLive = Boolean(API);

const CLARIFY: Record<Lang, string> = {
  de: " Das Bundesgericht stützt sich dabei auf die im Entscheid genannten Erwägungen.",
  fr: " Le Tribunal fédéral se fonde à cet égard sur les considérants mentionnés dans l'arrêt.",
};

export async function suggestRevision(
  c: CaseRecord,
  lang: Lang,
  index: number,
  current: string,
  instruction: string,
): Promise<Suggestion> {
  if (API) {
    const res = await fetch(`${API}/suggest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caseId: c.id, lang, paragraph: current, instruction }),
    });
    if (!res.ok) throw new Error("Apertus unavailable");
    const j = (await res.json()) as { text: string; sources?: string[] };
    return { text: j.text, sources: j.sources ?? [], demo: false };
  }
  await new Promise((r) => setTimeout(r, 500));
  const prepared = c.demoSuggestion?.[lang];
  if (prepared && prepared.paragraph === index) return { text: prepared.text, sources: prepared.sources, demo: true };
  return { text: current.trim() + CLARIFY[lang], sources: c.sources[lang][index] ?? [], demo: true };
}
