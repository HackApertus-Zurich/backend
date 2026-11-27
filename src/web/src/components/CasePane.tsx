import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import type { CaseRecord } from "@/data/cases";

import type { Passage } from "@/lib/evidence";
import { api } from "@/team/api.js";

type RulingScore = { case_id: string; score: number | null; reason: string | null };

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function CasePane({
  c,
  highlight,
  passages = [],
  onExcerpt,
}: {
  c: CaseRecord;
  highlight: { id: string; n: number } | null;
  passages?: Passage[];
  onExcerpt?: (text: string, passages: Passage[]) => void;
}) {
  const [result, setResult] = useState<{ id: string; ruling: RulingScore | null }>();
  const caseId = c.id;

  useEffect(() => {
    const request = new AbortController();
    const query = new URLSearchParams({ case_id: caseId });
    api
      .get(`/api/rulings?${query}`, request.signal)
      .then((rulings: RulingScore[]) => {
        if (!request.signal.aborted) {
          setResult({
            id: caseId,
            ruling: rulings.find((ruling) => ruling.case_id === caseId) ?? null,
          });
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setResult({ id: caseId, ruling: null });
      });
    return () => request.abort();
  }, [caseId]);

  const loading = result?.id !== caseId;
  const ruling = loading ? null : result.ruling;
  const score =
    typeof ruling?.score === "number" && Number.isFinite(ruling.score) ? ruling.score : null;

  const readSelection = (container: HTMLElement) => {
    const selection = window.getSelection();
    const text = selection?.toString().trim();
    const paragraph = (node: Node | null | undefined) =>
      (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(
        "[data-passage]",
      );
    const start = paragraph(selection?.anchorNode);
    const end = paragraph(selection?.focusNode);
    if (
      !text ||
      text.length < 4 ||
      !start ||
      !end ||
      !container.contains(start) ||
      !container.contains(end)
    )
      return;
    const first = Math.min(Number(start.dataset["passage"]), Number(end.dataset["passage"]));
    const last = Math.max(Number(start.dataset["passage"]), Number(end.dataset["passage"]));
    onExcerpt?.(
      text,
      Array.from({ length: last - first + 1 }, (_, i) =>
        first === last ? { index: first, quote: text } : { index: first + i },
      ),
    );
    selection?.removeAllRanges();
  };
  return (
    <article className="mx-auto max-w-2xl px-6 py-7 md:px-8 md:py-9">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="glass-chip inline-flex rounded-full px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {c.status === "awaiting" ? "Intake queue" : "Reference data set"}
        </p>
        {c.url && (
          <a
            href={c.url}
            target="_blank"
            rel="noreferrer"
            className="soft-control ml-auto inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium hover:bg-secondary"
          >
            Open original judgment <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
          </a>
        )}
      </div>
      <p className="mt-6 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {c.id}
      </p>
      <h1 className="mt-2 font-display text-[2rem] font-medium leading-[1.08] tracking-[-0.035em] md:text-[2.65rem]">
        {c.title}
      </h1>
      {(c.decisionDate || c.publicationDate) && (
        <p className="mt-4 text-sm text-muted-foreground">
          {c.decisionDate && (
            <>
              Decided <time dateTime={c.decisionDate}>{fmt(c.decisionDate)}</time>
            </>
          )}
          {c.decisionDate && c.publicationDate && " · "}
          {c.publicationDate && (
            <>
              Published <time dateTime={c.publicationDate}>{fmt(c.publicationDate)}</time>
            </>
          )}
        </p>
      )}
      <section className="mt-8 border-t border-border pt-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-sm font-bold">Relevance to Suva</h2>
          {score !== null && (
            <span className="text-xs text-muted-foreground">
              <span className="font-display text-3xl font-medium text-accent">{score}</span>
              /100
            </span>
          )}
        </div>
        {score === null ? (
          <p className="mt-2 text-sm text-muted-foreground" role="status">
            {loading ? "Loading relevance score…" : "Relevance score unavailable."}
          </p>
        ) : (
          <>
            {ruling?.reason && (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{ruling.reason}</p>
            )}
            <div
              className="score-track mt-5"
              role="meter"
              aria-label="Relevance score"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={score}
            >
              <span className="score-thumb" style={{ left: `${score}%` }} />
            </div>
          </>
        )}
      </section>
      <section className="mt-8 border-t border-border pt-5">
        <h2 className="text-sm font-bold">Judgment</h2>
        {c.judgment?.some((p) => p.heading) && (
          <nav aria-label="Jump to judgment section" className="mt-3 flex flex-wrap gap-2">
            {c.judgment
              .filter((p) => p.heading)
              .map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className="soft-control rounded-full px-3 py-1 text-xs"
                  onClick={() =>
                    document.getElementById(`para-${p.id}`)?.scrollIntoView({ block: "start" })
                  }
                >
                  <span lang={c.sourceLanguage ?? "und"} translate="no">
                    {p.heading}
                  </span>
                </button>
              ))}
          </nav>
        )}
        {c.judgment ? (
          <div
            className="mt-3 space-y-1 font-sans text-[1rem] leading-7"
            onPointerUp={(event) => readSelection(event.currentTarget)}
            onKeyUp={(event) => {
              if (event.shiftKey) readSelection(event.currentTarget);
            }}
          >
            <p className="text-xs text-muted-foreground">
              Select text to propose an excerpt for your summary.
            </p>
            {c.judgment.map((p, index) => {
              const ranges = passages
                .filter((passage) => passage.index === index)
                .flatMap((match) => {
                  const from = match.offset ?? (match.quote ? p.text.indexOf(match.quote) : 0);
                  return from < 0
                    ? []
                    : [
                        {
                          from,
                          end: Math.min(
                            p.text.length,
                            from + (match.quote?.length ?? p.text.length),
                          ),
                        },
                      ];
                });
              const edges = [
                ...new Set([0, p.text.length, ...ranges.flatMap(({ from, end }) => [from, end])]),
              ].sort((a, b) => a - b);
              return (
                <div
                  key={p.id + (highlight?.id === p.id ? highlight.n : "")}
                  id={`para-${p.id}`}
                  data-passage={index}
                  data-testid={`para-${p.id}`}
                  className={`scroll-mt-24 rounded-2xl px-3 py-3 ${highlight?.id === p.id ? "flash" : ""}`}
                >
                  <span className="mr-2 font-sans text-xs font-bold text-accent" aria-hidden="true">
                    {p.id}
                  </span>
                  <span
                    className={p.heading ? "whitespace-pre-wrap font-bold" : "whitespace-pre-wrap"}
                    lang={c.sourceLanguage ?? "und"}
                    translate="no"
                  >
                    {edges.slice(1).map((end, i) => {
                      const from = edges[i] ?? 0;
                      const text = p.text.slice(from, end);
                      return ranges.some((range) => from >= range.from && end <= range.end) ? (
                        <mark key={from} className="rounded bg-yellow-200 text-black">
                          {text}
                        </mark>
                      ) : (
                        text
                      );
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="soft-control mt-3 rounded-2xl px-4 py-3 text-sm leading-6 text-muted-foreground">
            {c.status === "awaiting" ? "Awaiting processing." : "Full text not in the dataset."} Use
            “Open original judgment” to read it.
          </p>
        )}
      </section>
    </article>
  );
}
