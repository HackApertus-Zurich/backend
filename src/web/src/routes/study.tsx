import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { TeamWorkspace } from "@/team/TeamWorkspace";
import { StudyPanes, type StudyPane } from "@/components/StudyPanes";
import type { SummaryLayout } from "@/components/StudySummary";
import { CasePane } from "@/components/CasePane";
import { NotebookPane, Segmented } from "@/components/NotebookPane";
import { useNotebook } from "@/lib/use-notebook";
import { matches, type Passage } from "@/lib/evidence";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
import { api } from "@/team/api";

type Dataset = "reference" | "web";
type WebJudgment = { case_id: string; subject: string | null };
const isCaseId = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 80 && /^[a-z0-9_]+\/[a-z0-9_/-]+$/i.test(value);

export const Route = createFileRoute("/study")({
  validateSearch: (search: Record<string, unknown>): { caseId?: string; dataset?: Dataset } => ({
    ...(isCaseId(search["caseId"]) ? { caseId: search["caseId"] } : {}),
    ...(search["dataset"] === "web" || search["dataset"] === "reference"
      ? { dataset: search["dataset"] }
      : {}),
  }),
  head: () =>
    pageHead(
      "Summary",
      "Read the source judgment on the left and edit its German or French summary on the right.",
    ),
  component: Study,
});
function Study() {
  const nb = useNotebook();
  const { caseId, dataset } = Route.useSearch();
  const navigate = Route.useNavigate();
  const source = dataset ?? (caseId ? "web" : "reference");
  const [web, setWeb] = useState<WebJudgment[] | null>(null);
  const [webError, setWebError] = useState(false);
  const [view, setView] = useState<StudyPane>("notebook");
  const [summaryLayout, setSummaryLayout] = useState<SummaryLayout>("both");

  useEffect(() => {
    if (source !== "web" || web !== null) return;
    const request = new AbortController();
    api
      .get("/api/rulings", request.signal)
      .then((rows: WebJudgment[]) => {
        if (!request.signal.aborted) setWeb(rows.filter((row) => isCaseId(row.case_id)));
      })
      .catch(() => {
        if (!request.signal.aborted) setWebError(true);
      });
    return () => request.abort();
  }, [source, web]);

  const webCaseId = caseId ?? web?.[0]?.case_id;
  const choices =
    source === "web"
      ? (web ?? []).map((judgment) => ({ id: judgment.case_id, title: judgment.subject }))
      : nb.cases;
  const currentId = source === "web" ? webCaseId : nb.current.id;
  const currentIndex = choices.findIndex((judgment) => judgment.id === currentId);
  const next =
    choices.length > 1 || currentIndex === -1
      ? choices[(currentIndex + 1) % choices.length]
      : undefined;

  const select = (id: string) => {
    if (source === "reference") nb.select(id);
    else void navigate({ search: { dataset: "web", caseId: id } });
  };

  return (
    <div className="study-main">
      <div className="study-controls mb-4">
        <label className="flex min-w-0 items-center gap-2 text-sm">
          <span className="sr-only shrink-0 sm:not-sr-only">Study judgment</span>
          <select
            className="w-full min-w-0 truncate rounded-full bg-popover px-3 py-2 text-xs"
            value={currentId ?? ""}
            disabled={choices.length === 0}
            onChange={(event) => select(event.target.value)}
          >
            {!currentId && <option value="">Select judgment</option>}
            {currentId && currentIndex === -1 && <option value={currentId}>{currentId}</option>}
            {choices.map((judgment) => (
              <option key={judgment.id} value={judgment.id}>
                {judgment.id}
                {judgment.title ? ` · ${judgment.title}` : ""}
              </option>
            ))}
          </select>
        </label>
        <Button variant="outline" disabled={!next} onClick={() => next && select(next.id)}>
          Next judgment
        </Button>
        <div className="study-dataset-switch">
          <Segmented
            label="Judgment data set"
            value={source}
            options={[
              { v: "reference", l: "Reference data set" },
              { v: "web", l: "Web dataset" },
            ]}
            onChange={(value) => {
              if (value === source) return;
              setWebError(false);
              void navigate({ search: { dataset: value }, resetScroll: false });
            }}
          />
        </div>
      </div>
      {source === "reference" ? (
        <StudyCase
          key={nb.current.id}
          nb={nb}
          view={view}
          setView={setView}
          layout={summaryLayout}
          setLayout={setSummaryLayout}
        />
      ) : webCaseId ? (
        <TeamWorkspace
          page="detail"
          caseId={webCaseId}
          studyView={view}
          onStudyViewChange={setView}
          summaryLayout={summaryLayout}
          onSummaryLayoutChange={setSummaryLayout}
        />
      ) : (
        <StudyPanes
          view={view}
          onViewChange={setView}
          status={
            <p role="status">
              {webError
                ? "Web dataset unavailable."
                : web === null
                  ? "Loading Web dataset…"
                  : "No judgments in Web dataset."}
            </p>
          }
        />
      )}
    </div>
  );
}
function StudyCase({
  nb,
  view,
  setView,
  layout,
  setLayout,
}: {
  nb: ReturnType<typeof useNotebook>;
  view: StudyPane;
  setView: (view: StudyPane) => void;
  layout: SummaryLayout;
  setLayout: (layout: SummaryLayout) => void;
}) {
  const [passages, setPassages] = useState<Passage[]>([]);
  const [proposal, setProposal] = useState<{ text: string; evidence: Passage[] } | null>(null);
  const [message, setMessage] = useState("");
  const lang = layout === "both" ? nb.lang : layout;
  const source = nb.current.judgment?.map((p) => p.text) ?? [];
  const sourceLanguage = nb.current.sourceLanguage ?? "und";
  const find = (text: string, allowLikely = false) =>
    matches(text, source, sourceLanguage !== lang, sourceLanguage, allowLikely);
  const [hl, setHl] = useState<{ id: string; n: number } | null>(null);
  const onSource = (id: string) => {
    setView("case");
    setHl((h) => ({ id, n: (h?.n ?? 0) + 1 }));
    requestAnimationFrame(() =>
      document
        .getElementById(`para-${id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
  };
  const show = (evidence: Passage[]) => {
    setPassages(evidence);
    const first = evidence[0];
    if (first) onSource(String(first.index + 1));
    setMessage(
      first
        ? "Possible source match. Verify the wording in the judgment."
        : "No wording match found in the local judgment.",
    );
  };
  const accept = () => {
    if (!proposal?.text.trim()) return;
    const draft = nb.caseState.drafts[lang];
    nb.update({
      ...nb.caseState,
      drafts: {
        ...nb.caseState.drafts,
        [lang]: {
          ...draft,
          author: "you",
          reviewed: false,
          paragraphs: [...draft.paragraphs, proposal.text.trim()],
          evidence: { ...draft.evidence, [draft.paragraphs.length]: proposal.evidence },
        },
      },
    });
    setProposal(null);
    setMessage("Addition saved to your summary.");
  };
  return (
    <main>
      <StudyPanes
        view={view}
        onViewChange={setView}
        status={<p role="status">{message}</p>}
        source={
          <CasePane
            c={nb.current}
            highlight={hl}
            passages={passages}
            onExcerpt={(text, evidence) => {
              setProposal({ text, evidence });
              setPassages(evidence);
              setView("notebook");
              setMessage("Review the selected excerpt before adding it.");
            }}
          />
        }
        summary={
          nb.ready ? (
            <NotebookPane
              c={nb.current}
              cs={nb.caseState}
              lang={lang}
              setLang={(lang) => {
                if (lang === nb.lang) return;
                nb.setLang(lang);
                setProposal(null);
                setPassages([]);
                setMessage("");
              }}
              layout={layout}
              setLayout={setLayout}
              update={nb.update}
              onSource={(id) => {
                setPassages([]);
                onSource(id);
              }}
              onEvidence={show}
            >
              {nb.ready && nb.current.status !== "awaiting" && (
                <section
                  className="mt-5 space-y-3 border-t border-border pt-4"
                  aria-label="Source matching"
                >
                  <details>
                    <summary className="cursor-pointer text-sm font-semibold">
                      Trace reference summary to the judgment
                    </summary>
                    <div className="mt-2 space-y-2" lang={lang}>
                      {nb.current.summaries[lang].flatMap((text, paragraph) =>
                        Array.from(
                          new Intl.Segmenter(lang, { granularity: "sentence" }).segment(text),
                          ({ segment, index }) => (
                            <button
                              type="button"
                              key={`${paragraph}-${index}`}
                              className="block w-full rounded-2xl px-3 py-2 text-left text-sm hover:bg-secondary focus-visible:ring"
                              onClick={() => show(find(segment, true))}
                            >
                              {segment}
                            </button>
                          ),
                        ),
                      )}
                    </div>
                  </details>
                  <label className="block text-xs font-semibold">
                    Propose an addition
                    <textarea
                      className="soft-control mt-1 block w-full rounded-2xl p-3 text-sm"
                      value={proposal?.text ?? ""}
                      onChange={(event) => {
                        const text = event.target.value;
                        const evidence = text.trim() ? find(text) : [];
                        setProposal({ text, evidence });
                        setPassages(evidence);
                        setMessage("");
                      }}
                    />
                  </label>
                  {proposal?.text.trim() && (
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" onClick={() => show(proposal.evidence)}>
                        Show possible sources
                      </Button>
                      <Button onClick={accept}>Accept addition</Button>
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setProposal(null);
                          setPassages([]);
                          setMessage("Proposal discarded.");
                        }}
                      >
                        Discard
                      </Button>
                    </div>
                  )}
                </section>
              )}
            </NotebookPane>
          ) : (
            <p className="p-8 text-sm">Loading notebook…</p>
          )
        }
      />
    </main>
  );
}
