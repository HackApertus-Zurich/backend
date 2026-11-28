import { createFileRoute, Link } from "@tanstack/react-router";
import { useRef } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, RotateCcw, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotebook } from "@/lib/use-notebook";
import { pageHead } from "@/lib/page-head";
const areas = [
  { name: "All areas", query: "" },
  { name: "Accident & causation", query: "causation|relapse" },
  { name: "Occupational disease", query: "occupational disease" },
  { name: "Benefits & compensation", query: "benefits|compensation" },
];
export const Route = createFileRoute("/go")({
  validateSearch: (s: Record<string, unknown>): { area?: string } =>
    typeof s["area"] === "string" ? { area: s["area"] } : {},
  head: () => pageHead("Go", "Review ranked judgments by legal area and save cases to study."),
  component: Go,
});
function Go() {
  const nb = useNotebook();
  const { area } = Route.useSearch();
  const navigate = Route.useNavigate();
  const start = useRef<number | null>(null);
  const selected = areas.find((a) => a.name === area) ?? areas[0];
  const cases = nb.cases.filter(
    (c) =>
      c.status !== "awaiting" &&
      (!selected?.query || new RegExp(selected.query, "i").test(c.title)),
  );
  const pending = cases.filter((c) => nb.status(c.id) === "Pending");
  const saved = cases.filter((c) => nb.status(c.id) === "To Study").length;
  const c = pending[0];
  const advance = (agree: boolean) => {
    if (!c || !nb.ready) return;
    nb.review(c.id, agree ? "Agreed" : "To Study");
    if (!agree) {
      nb.select(c.id);
      void navigate({ to: "/study", search: { dataset: "reference" } });
    }
  };
  return (
    <main className="split-page">
      <section className="input-glass px-6 py-7 sm:p-9">
        <div className="eyebrow">01 / YOUR INTERESTS</div>
        <h1 className="mt-8 text-4xl font-normal">A case for you.</h1>
        <p className="mt-3 text-sm text-muted-foreground">Legal areas</p>
        <div role="group" aria-label="Legal area" className="mt-7 space-y-3">
          {areas.map((a) => (
            <Button
              key={a.name}
              variant="ghost"
              aria-pressed={selected?.name === a.name}
              className={`input-row h-auto w-full justify-between whitespace-normal text-left ${selected?.name === a.name ? "area-selected" : ""}`}
              onClick={() => {
                void navigate({ to: ".", search: { area: a.name }, resetScroll: false });
              }}
            >
              {a.name}
              {selected?.name === a.name ? <Check /> : <ArrowUpRight />}
            </Button>
          ))}
        </div>
        <div className="mt-10 flex justify-between border-t pt-5 text-xs text-muted-foreground">
          <span>{pending.length} pending</span>
          <span>{saved} saved to study</span>
        </div>
        <p className="mt-5 text-[10px] text-muted-foreground">
          Reference data set · Demo relevance scores
        </p>
      </section>
      <section
        className="output-paper flex min-h-[470px] flex-col px-6 py-7 sm:p-9"
        aria-label="Case review"
        tabIndex={0}
        style={{ touchAction: "pan-y" }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          advance(event.key === "ArrowRight");
        }}
        onPointerDown={(e) => {
          if (!(e.target as Element).closest("button, a")) start.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          const delta = e.clientX - start.current;
          start.current = null;
          if (Math.abs(delta) > 70) advance(delta > 0);
        }}
        onPointerCancel={() => {
          start.current = null;
        }}
      >
        <div className="flex justify-between text-xs text-muted-foreground">
          <span role="status">
            {cases.length - pending.length} / {cases.length} reviewed
          </span>
          <Button variant="outline" onClick={() => nb.undoReview?.()} disabled={!nb.undoReview}>
            <RotateCcw /> Undo review
          </Button>
        </div>
        {c ? (
          <>
            <p className="mt-12 font-mono text-xs text-muted-foreground">{c.id}</p>
            <h2 className="mt-4 text-3xl font-normal leading-tight">{c.title}</h2>
            <p className="mt-6 text-sm leading-6 text-muted-foreground">
              {c.relevance?.explanation ?? "Awaiting processing."}
            </p>
            <div className="mt-7 flex items-baseline gap-2">
              <span className="text-4xl text-accent">{c.relevance?.score ?? "—"}</span>
              <span className="text-xs text-muted-foreground">Demo relevance / 100</span>
            </div>
            <div className="mt-auto flex items-center justify-between gap-3 pt-10">
              <Button
                variant="outline"
                size="icon"
                className="rounded-full"
                aria-label="Save to study"
                title="Save to study"
                onClick={() => advance(false)}
              >
                <BookOpen />
              </Button>
              <Button asChild variant="ghost">
                <Link to="/study" search={{ dataset: "reference" }} onClick={() => nb.select(c.id)}>
                  Open in Summary <ArrowUpRight />
                </Link>
              </Button>
              <Button
                size="icon"
                className="round-command"
                aria-label="Agree with ranking"
                title="Agree with ranking"
                onClick={() => advance(true)}
              >
                <Check />
              </Button>
            </div>
          </>
        ) : (
          <div className="my-auto py-12">
            <Check className="mb-6 size-8 text-accent" />
            <h2 className="text-3xl">You're all caught up.</h2>
            <p className="mt-3 text-sm text-muted-foreground">
              {saved} saved to study in this session.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild>
                <Link to="/study" search={{ dataset: "reference" }}>
                  Open in Summary <ArrowRight />
                </Link>
              </Button>
            </div>
          </div>
        )}
        <div className="mt-7 flex justify-between text-[10px] text-muted-foreground">
          <span>
            <ArrowLeft className="mr-1 inline size-3" />
            Save to study
          </span>
          <span>
            Agree with ranking
            <ArrowRight className="ml-1 inline size-3" />
          </span>
        </div>
      </section>
    </main>
  );
}
