import type { JudgmentHit } from "@/lib/judgment-search";

export function JudgmentResultContent({ hit }: { hit: JudgmentHit }) {
  return (
    <>
      <span className="block font-mono text-xs text-muted-foreground">
        {hit.id} · {hit.team ? "Web dataset" : "Reference data set"}
      </span>
      <span className="block">{hit.title ?? "Federal Supreme Court judgment"}</span>
      {hit.excerpt && (
        <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
          {hit.excerpt.before}
          <mark className="rounded bg-highlight px-0.5 font-semibold text-foreground">
            {hit.excerpt.match}
          </mark>
          {hit.excerpt.after}
        </span>
      )}
    </>
  );
}
