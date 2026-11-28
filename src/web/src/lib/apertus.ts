import type { CaseRecord, Lang } from "@/data/cases";

export interface Suggestion {
  text: string;
  sources: string[];
}

const API = import.meta.env["VITE_APERTUS_URL"] as string | undefined;
export const apertusLive = Boolean(API);

export async function suggestRevision(
  c: CaseRecord,
  lang: Lang,
  current: string,
  instruction: string,
): Promise<Suggestion> {
  if (!API) throw new Error("Apertus unavailable");

  const res = await fetch(`${API}/suggest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ caseId: c.id, lang, paragraph: current, instruction }),
  });
  if (!res.ok) throw new Error("Apertus unavailable");
  const j = (await res.json()) as { text: string; sources?: string[] };
  return { text: j.text, sources: j.sources ?? [] };
}
