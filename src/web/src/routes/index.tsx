import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, BookOpen, Check, FileText, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotebook } from "@/lib/use-notebook";
import { pageHead } from "@/lib/page-head";
import { api } from "@/team/api";

type FeaturedJudgment = {
  case_id: string;
  title: string | null;
  decision_date: string | null;
  score: number;
  summary_de: string | null;
  summary_fr: string | null;
  summary_status: string | null;
};

const scoreFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });
export const Route = createFileRoute("/")({
  head: () =>
    pageHead(
      "Dashboard",
      "Your judgments, review progress and bilingual legal summaries in one workspace.",
    ),
  component: Dashboard,
});
function Dashboard() {
  const nb = useNotebook();
  const reviewed = nb.caseState.drafts[nb.lang].reviewed;
  const historical = nb.cases.filter((c) => c.status !== "awaiting");
  const pending = historical.filter((c) => nb.status(c.id) === "Pending").length;
  const saved = historical.filter((c) => nb.status(c.id) === "To Study").length;
  const caseId = nb.current.id;
  const [response, setResponse] = useState<{ caseId: string; judgment: FeaturedJudgment | null }>();

  useEffect(() => {
    const request = new AbortController();
    const url = `/api/dashboard/featured?case_id=${encodeURIComponent(caseId)}`;
    api
      .get(url, request.signal)
      .then(({ judgment }: { judgment: FeaturedJudgment | null }) => {
        if (!request.signal.aborted) setResponse({ caseId, judgment });
      })
      .catch(() => {
        if (!request.signal.aborted) setResponse({ caseId, judgment: null });
      });
    return () => request.abort();
  }, [caseId]);

  const loading = response?.caseId !== caseId;
  const featured = loading ? null : response.judgment;
  const shownId = featured?.case_id ?? caseId;
  const decisionDate = featured ? featured.decision_date : nb.current.decisionDate;
  const date = decisionDate ? new Date(`${decisionDate}T12:00:00`) : null;
  const summary = featured
    ? (nb.lang === "de" ? featured.summary_de : featured.summary_fr)?.split(/\n+/).find(Boolean)
    : nb.caseState.drafts[nb.lang].paragraphs[0];
  const score = featured ? scoreFormat.format(featured.score) : null;
  const filledArc = featured ? Math.min(100, Math.max(0, featured.score)) * 3.8956 : 0;
  return (
    <main className="dashboard-grid">
      <div className="dashboard-input">
        <section className="input-glass dashboard-source">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span>YOUR WORKSPACE</span>
            <span className="demo-label">Reference data set</span>
          </div>
          <h1 className="mt-9 text-4xl font-normal">
            A clearer
            <br />
            perspective.
          </h1>
          <div className="mt-8 space-y-3">
            <Link to="/list" search={{ source: "local" }} className="input-row">
              <span className="input-icon">
                <FileText className="size-4" />
              </span>
              <span>Reference data set</span>
              <span className="ml-auto">{nb.cases.length}</span>
            </Link>
            <Link to="/study" className="input-row">
              <span className="input-icon">
                <BookOpen className="size-4" />
              </span>
              <span>Current notebook</span>
              <ArrowUpRight className="ml-auto size-4" />
            </Link>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="ghost" className="rounded-full">
              <Link to="/evaluation">Evaluation</Link>
            </Button>
          </div>
          <div className="mt-5 flex flex-wrap gap-3 text-xs">
            <Link to="/list" search={{ source: "local", status: "Pending" }}>
              {pending} pending reviews
            </Link>
            <Link to="/list" search={{ source: "local", status: "To Study" }}>
              {saved} saved to study
            </Link>
          </div>
          <div className="mt-7 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">CONTINUE READING</p>
              <p className="mt-1 font-mono text-xs">{nb.current.id}</p>
            </div>
            <Button asChild size="icon" className="round-command">
              <Link to="/study" aria-label="Continue studying">
                <ArrowRight />
              </Link>
            </Button>
          </div>
          <p className="mt-7 text-center text-[10px] text-muted-foreground">
            {nb.savedAt ? "Saved on this device" : "Your personal case notebook"} · DE / FR
          </p>
        </section>
        <Link to="/go" className="dark-discovery">
          <div>
            <p className="text-3xl">
              Find your
              <br className="sm:hidden" /> next case.
            </p>
            <p className="mt-1 text-sm text-inverse-muted">Explore by legal area</p>
          </div>
          <span className="mt-5 flex items-center justify-end gap-2 text-xs">
            Go discover <ArrowUpRight className="size-4" />
          </span>
        </Link>
      </div>
      <section className="output-paper dashboard-output" aria-label="Featured judgment">
        <div className="output-date-strip">
          <div>
            <span className="block text-4xl font-normal">
              {date ? date.toLocaleDateString("en-GB", { weekday: "short" }) : "New"}
            </span>
            <span className="block text-4xl text-muted-foreground">
              {date ? date.getDate() : "—"}
            </span>
            <span className="mt-2 block text-xs text-muted-foreground">
              {date
                ? date.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
                : "Awaiting processing"}
            </span>
          </div>
          <div className="relative z-10 mt-auto">
            <p className="font-mono text-[10px]">{shownId}</p>
            <p className="mt-2 text-xs">
              Federal
              <br />
              Supreme Court
            </p>
          </div>
          <div className="mt-12 flex items-center gap-2 text-xs">
            <Sparkles className="size-5" /> Suva
          </div>
        </div>
        <div className="output-content">
          <div className="text-right text-[10px] text-muted-foreground">
            CASE INSIGHT
            <br />
            {nb.lang.toUpperCase()} SUMMARY
          </div>
          <div
            className="relevance-art"
            aria-label={
              score ? `Relevance score ${score} out of 100` : "Relevance score unavailable"
            }
          >
            <svg viewBox="0 0 160 160" className="w-full" aria-hidden="true">
              <circle cx="80" cy="80" r="62" className="chart-base" />
              <circle
                cx="80"
                cy="80"
                r="62"
                className="chart-value"
                strokeDasharray={`${filledArc} 390`}
              />
            </svg>
            <div className="absolute inset-0 grid content-center text-center">
              <span className="text-4xl">{score ?? "—"}</span>
              <span className="mt-1 text-[10px]">
                {loading ? "LOADING SCORE" : score ? "RELEVANCE / 100" : "SCORE UNAVAILABLE"}
              </span>
            </div>
          </div>
          <div className="relative z-10 mt-auto">
            <h2 className="text-lg font-normal leading-snug">
              {featured ? (featured.title ?? featured.case_id) : nb.current.title}
            </h2>
            <p lang={nb.lang} className="mt-4 line-clamp-4 text-xs leading-5 text-muted-foreground">
              {summary ||
                (featured ? "No team summary available in this language." : "Awaiting processing")}
            </p>
            <div className="mt-6 flex items-center justify-between gap-2">
              <span className="text-[10px] text-muted-foreground">
                <Check className="mr-1 inline size-3" />
                {featured
                  ? featured.summary_status === "approved"
                    ? "Approved"
                    : featured.summary_status
                      ? "Draft summary"
                      : "Scored"
                  : reviewed
                    ? "Reviewed"
                    : "Ready to review"}
              </span>
              <Button asChild className="rounded-full px-3 text-xs">
                <Link to="/study" search={featured ? { caseId: featured.case_id } : {}}>
                  Open in Summary <ArrowUpRight />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
