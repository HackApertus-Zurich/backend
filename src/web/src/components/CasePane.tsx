import { Ui } from "@/lib/ui-language";
import { useEffect, useRef, useState } from "react";
import { StudySourceTabs, type StudySourceTab } from "@/components/StudySourceTabs";
import { RelevancePanel } from "@/components/RelevancePanel";
import { scrollToPassage, type Explain, type TriageRow } from "@/lib/relevance-explain";
import type { CaseRecord } from "@/data/cases";

import type { Passage } from "@/lib/evidence";
import { api } from "@/team/api.js";

type RulingScore = { triage: TriageRow | null; explain: Explain | null; language?: string | null };

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function CasePane({
  c,
  highlight,
  sourceTab,
  onSourceTabChange,
  passages = [],
  onSourceCapture,
  coveredExcerpts,
}: {
  c: CaseRecord;
  sourceTab: StudySourceTab;
  onSourceTabChange: (tab: StudySourceTab) => void;
  highlight: { id: string; n: number } | null;
  passages?: Passage[];
  coveredExcerpts?: ReadonlySet<string>;
  onSourceCapture?: (element: HTMLElement, point?: { x: number; y: number }) => void;
}) {
  const [result, setResult] = useState<{ id: string; ruling: RulingScore | null }>();
  const caseId = c.id;

  useEffect(() => {
    const request = new AbortController();
    // The full ruling record carries the stored signals (topics, quotes, rule features) behind the score;
    // /api/explain adds the current weights and cutoffs. Unscored or unknown rulings answer 404.
    const path = caseId.split("/").map(encodeURIComponent).join("/");
    Promise.all([
      api.get(`/api/rulings/${path}`, request.signal),
      api.get(`/api/explain/${path}`, request.signal).catch(() => null),
    ])
      .then(
        ([detail, explain]: [
          { triage?: TriageRow; ruling?: { language?: string } },
          Explain | null,
        ]) => {
          if (!request.signal.aborted) {
            setResult({
              id: caseId,
              ruling: {
                triage: detail?.triage ?? null,
                explain,
                language: detail?.ruling?.language ?? null,
              },
            });
          }
        },
      )
      .catch(() => {
        if (!request.signal.aborted) setResult({ id: caseId, ruling: null });
      });
    return () => request.abort();
  }, [caseId]);

  const judgmentRef = useRef<HTMLDivElement>(null);
  const [pendingPassage, setPendingPassage] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingPassage || sourceTab !== "original") return;
    const frame = requestAnimationFrame(() => {
      scrollToPassage(judgmentRef.current, pendingPassage);
      setPendingPassage(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingPassage, sourceTab]);

  const loading = result?.id !== caseId;
  const ruling = loading ? null : result.ruling;

  return (
    <article className="mx-auto max-w-2xl px-6 py-7 md:px-8 md:py-9">
      <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {c.id}
      </p>
      <h1 className="mt-2 font-display text-[2rem] font-medium leading-[1.08] tracking-[-0.035em] md:text-[2.65rem]">
        {c.title}
      </h1>
      {(c.decisionDate || c.publicationDate) && (
        <p className="mt-4 text-sm text-muted-foreground">
          {c.decisionDate && (
            <>
              <Ui>{"Decided"}</Ui> <time dateTime={c.decisionDate}>{fmt(c.decisionDate)}</time>
            </>
          )}
          {c.decisionDate && c.publicationDate && " · "}
          {c.publicationDate && (
            <>
              <Ui>{"Published"}</Ui>{" "}
              <time dateTime={c.publicationDate}>{fmt(c.publicationDate)}</time>
            </>
          )}
        </p>
      )}
      <StudySourceTabs
        value={sourceTab}
        onChange={onSourceTabChange}
        relevance={
          <>
            <RelevancePanel
              triage={ruling?.triage}
              loading={loading}
              explain={ruling?.explain}
              sourceLanguage={ruling?.language ?? c.sourceLanguage}
              onShowPassage={
                c.judgment
                  ? (passage) => {
                      setPendingPassage(passage);
                      onSourceTabChange("original");
                    }
                  : undefined
              }
            />
          </>
        }
        original={
          <section className="pt-3">
            <h2 className="text-sm font-bold">
              <Ui>{"Judgment"}</Ui>
            </h2>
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
                ref={judgmentRef}
                className="mt-3 space-y-1 font-sans text-[1rem] leading-7"
                onPointerUp={(event) =>
                  onSourceCapture?.(event.currentTarget, { x: event.clientX, y: event.clientY })
                }
                onKeyUp={(event) => {
                  if (event.shiftKey) onSourceCapture?.(event.currentTarget);
                }}
              >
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
                              covered: Boolean(match.quote && coveredExcerpts?.has(match.quote)),
                              end: Math.min(
                                p.text.length,
                                from + (match.quote?.length ?? p.text.length),
                              ),
                            },
                          ];
                    });
                  const edges = [
                    ...new Set([
                      0,
                      p.text.length,
                      ...ranges.flatMap(({ from, end }) => [from, end]),
                    ]),
                  ].sort((a, b) => a - b);
                  return (
                    <div
                      key={p.id + (highlight?.id === p.id ? highlight.n : "")}
                      id={`para-${p.id}`}
                      data-passage={index}
                      data-testid={`para-${p.id}`}
                      className={`scroll-mt-24 rounded-2xl px-3 py-3 ${highlight?.id === p.id ? "flash" : ""}`}
                    >
                      <span
                        className="mr-2 font-sans text-xs font-bold text-accent"
                        aria-hidden="true"
                      >
                        {p.id}
                      </span>
                      <span
                        data-study-source={index}
                        className={
                          p.heading ? "whitespace-pre-wrap font-bold" : "whitespace-pre-wrap"
                        }
                        lang={c.sourceLanguage ?? "und"}
                        translate="no"
                      >
                        {edges.slice(1).map((end, i) => {
                          const from = edges[i] ?? 0;
                          const text = p.text.slice(from, end);
                          const matching = ranges.filter(
                            (range) => from >= range.from && end <= range.end,
                          );
                          return matching.length ? (
                            <mark
                              key={from}
                              className={
                                matching.some(({ covered }) => covered)
                                  ? "study-covered rounded"
                                  : "rounded bg-yellow-200 text-black"
                              }
                            >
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
                {c.status === "awaiting" ? "Awaiting processing." : "Full text not in the dataset."}{" "}
                Use “Open original judgment” to read it.
              </p>
            )}
          </section>
        }
      />
    </article>
  );
}
