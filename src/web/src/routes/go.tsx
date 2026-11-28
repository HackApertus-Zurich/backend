import { Ui } from "@/lib/ui-language";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, RotateCcw, BookOpen } from "lucide-react";
import { Segmented } from "@/components/NotebookPane";
import { RelevanceGauge } from "@/components/RelevanceGauge";
import { Button } from "@/components/ui/button";
import { useNotebook } from "@/lib/use-notebook";
import { pageHead } from "@/lib/page-head";
import { api } from "@/team/api";

type Dataset = "reference" | "web";
type Ruling = {
  case_id: string;
  subject: string | null;
  legal_field: string | null;
  decision_date: string | null;
  publication_date: string | null;
  language: string | null;
  score: number | null;
  reason: string | null;
};

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
function parseDate(value: string | undefined) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

export const Route = createFileRoute("/go")({
  validateSearch: (search: Record<string, unknown>): { dataset?: Dataset } =>
    search["dataset"] === "reference" || search["dataset"] === "web"
      ? { dataset: search["dataset"] }
      : {},
  head: () => pageHead("On the go", "Review ranked judgments and save cases to study."),
  component: Go,
});
function Go() {
  const nb = useNotebook();
  const { dataset = "web" } = Route.useSearch();
  const navigate = Route.useNavigate();
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const rulings = useQuery({
    queryKey: ["ranked-rulings"],
    queryFn: ({ signal }): Promise<Ruling[]> => api.get("/api/rulings", signal),
  });
  const liveRulings = rulings.data ?? [];
  const byCaseId = new Map(liveRulings.map((ruling) => [ruling.case_id, ruling]));
  const cases =
    dataset === "web"
      ? liveRulings.map((ruling) => ({
          id: ruling.case_id,
          title: ruling.subject || ruling.legal_field || ruling.case_id,
          decisionDate: ruling.decision_date ?? undefined,
          publicationDate: ruling.publication_date ?? undefined,
          sourceLanguage: ruling.language,
          summaryCount: 0,
        }))
      : nb.cases
          .filter((judgment) => judgment.status !== "awaiting")
          .map((judgment) => ({
            ...judgment,
            summaryCount: judgment.summaries[nb.lang].length,
          }));
  const pending = cases.filter((judgment) => nb.status(judgment.id) === "Pending");
  const saved = cases.filter((judgment) => nb.status(judgment.id) === "To Study");
  const c = pending[0];
  const score = c ? byCaseId.get(c.id) : undefined;
  const decisionDate = parseDate(c?.decisionDate);
  const publicationDate = parseDate(c?.publicationDate);
  const webUnavailable = dataset === "web" && !rulings.data;
  const advance = (saveToStudy: boolean) => {
    if (!c || !nb.ready) return;
    nb.review(c.id, saveToStudy ? "To Study" : "Read");
  };
  return (
    <main className="dataset-workspace">
      <h1 className="sr-only">
        <Ui>{"On the go"}</Ui>
      </h1>
      <div className="dataset-toolbar">
        <Segmented
          label="Judgment data set"
          value={dataset}
          options={[
            { v: "reference", l: "Reference data set" },
            { v: "web", l: "Web dataset" },
          ]}
          onChange={(value) => {
            if (value === dataset) return;
            void navigate({ search: { dataset: value }, resetScroll: false });
          }}
        />
      </div>
      <section
        className="swipe-review output-paper mx-auto flex h-[clamp(28rem,75dvh,36rem)] w-full max-w-2xl flex-col px-6 py-7 sm:p-9"
        aria-label="Case review"
        tabIndex={0}
        style={{ touchAction: "pan-y" }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          advance(event.key === "ArrowRight");
        }}
        onPointerDown={(event) => {
          if (
            !event.isPrimary ||
            event.button !== 0 ||
            (event.target as Element).closest("button, a")
          )
            return;
          start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
          if (event.pointerType === "touch") event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          const origin = start.current;
          if (!origin || event.pointerId !== origin.id) return;
          start.current = null;
          const dx = event.clientX - origin.x;
          const dy = event.clientY - origin.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) advance(dx > 0);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
      >
        <div className="swipe-review-progress flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="swipe-progress-count">
            <span role="status">
              {cases.length - pending.length} / {cases.length} <Ui>reviewed</Ui>
            </span>
            {cases.length > 0 && (
              <progress
                aria-hidden="true"
                className="swipe-progress-meter"
                max={cases.length}
                value={cases.length - pending.length}
              />
            )}
          </div>
          <Button variant="outline" onClick={() => nb.undoReview?.()} disabled={!nb.undoReview}>
            <RotateCcw /> <Ui>{"Undo review"}</Ui>
          </Button>
        </div>
        {webUnavailable ? (
          <div className="my-auto py-12">
            <p role="status">
              {rulings.isError ? "Could not load the Web dataset." : "Loading judgments…"}
            </p>
            {rulings.isError && (
              <Button className="mt-4" variant="outline" onClick={() => void rulings.refetch()}>
                <Ui>{"Retry"}</Ui>
              </Button>
            )}
          </div>
        ) : c ? (
          <>
            <div
              key={`${dataset}:${c.id}`}
              className="swipe-review-body my-5 min-h-0 flex-1 overflow-y-auto overscroll-y-contain"
            >
              <div className="grid min-h-full gap-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <aside
                  aria-label="Decision details"
                  className="swipe-review-meta rounded-2xl bg-muted p-4 sm:p-5"
                >
                  <span className="inline-block max-w-full break-words rounded-full bg-card px-3 py-1 font-mono text-xs">
                    {c.id}
                  </span>
                  <h2 className="mt-3 break-words text-xl font-medium leading-snug">{c.title}</h2>
                  <dl className="mt-4 space-y-3 border-t border-border pt-4 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <Ui>{"Decided"}</Ui>
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        {decisionDate ? (
                          <time dateTime={c.decisionDate}>{dateFormat.format(decisionDate)}</time>
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        <Ui>{"Published"}</Ui>
                      </dt>
                      <dd className="mt-0.5 font-medium">
                        {publicationDate ? (
                          <time dateTime={c.publicationDate}>
                            {dateFormat.format(publicationDate)}
                          </time>
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>
                    {c.sourceLanguage && (
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          <Ui>{"Original language"}</Ui>
                        </dt>
                        <dd className="uppercase">{c.sourceLanguage}</dd>
                      </div>
                    )}
                    {c.summaryCount > 0 && (
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          Summary paragraphs ({nb.lang.toUpperCase()})
                        </dt>
                        <dd>{c.summaryCount}</dd>
                      </div>
                    )}
                  </dl>
                </aside>
                <div className="swipe-review-rating flex min-w-0 flex-col gap-4">
                  <div className="grid justify-items-center [&_.relevance-art]:m-0">
                    <RelevanceGauge score={score?.score} loading={rulings.isPending} />
                  </div>
                  <div>
                    <p className="break-words text-sm leading-6 text-muted-foreground">
                      {score?.reason ??
                        (rulings.isPending
                          ? "Loading relevance…"
                          : "No scoring explanation available.")}
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <div className="swipe-review-actions flex shrink-0 items-center justify-between gap-2 border-t pt-4">
              <Button
                size="icon"
                className="round-command swipe-read"
                aria-label="Mark as read"
                title="Mark as read"
                onClick={() => advance(false)}
              >
                <Check />
                <span className="swipe-action-label">
                  <Ui>Mark as read</Ui>
                </span>
              </Button>
              <Button asChild variant="outline" className="swipe-open">
                <Link
                  to="/study"
                  search={dataset === "web" ? { dataset, caseId: c.id } : { dataset }}
                  onClick={() => {
                    if (dataset === "reference") nb.select(c.id);
                  }}
                >
                  <Ui>{"Open in Summary"}</Ui> <ArrowUpRight />
                </Link>
              </Button>
              <Button
                size="icon"
                className="round-command swipe-save"
                aria-label="Save to study"
                title="Save to study"
                onClick={() => advance(true)}
              >
                <BookOpen />
                <span className="swipe-action-label">
                  <Ui>Save to study</Ui>
                </span>
              </Button>
            </div>
          </>
        ) : (
          <div className="my-auto py-12">
            <Check className="mb-6 size-8 text-accent" />
            <h2 className="text-3xl">
              <Ui>{"You're all caught up."}</Ui>
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">{saved.length} saved to study.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link
                  to="/study"
                  search={
                    dataset === "web" && saved[0] ? { dataset, caseId: saved[0].id } : { dataset }
                  }
                  onClick={() => {
                    if (dataset === "reference" && saved[0]) nb.select(saved[0].id);
                  }}
                >
                  <Ui>{"Open in Summary"}</Ui> <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
        )}
        <div className="swipe-hints mt-7 flex justify-between text-[10px] text-muted-foreground">
          <span>
            <ArrowLeft className="mr-1 inline size-3" />
            <Ui>{"Mark as read"}</Ui>
          </span>
          <span>
            <Ui>{"Save to study"}</Ui>
            <ArrowRight className="ml-1 inline size-3" />
          </span>
        </div>
      </section>
    </main>
  );
}
