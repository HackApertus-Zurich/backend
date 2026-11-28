import { Ui } from "@/lib/ui-language";
import { HighlightControls, HighlightResults } from "@/components/StudyHighlight";
import { useJudgmentActivity } from "@/lib/use-judgment-activity";
import { useStudyHighlight } from "@/lib/use-study-highlight";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { TeamWorkspace } from "@/team/TeamWorkspace";
import { StudyPanes, type StudyPane } from "@/components/StudyPanes";
import type { Lang } from "@/data/cases";
import type { StudySourceTab } from "@/components/StudySourceTabs";
import { StudySummaryHeader, type SummaryLayout } from "@/components/StudySummary";
import { CasePane } from "@/components/CasePane";
import { NotebookPane, Segmented } from "@/components/NotebookPane";
import { useNotebook } from "@/lib/use-notebook";
import { coveredSourcePassages, matches, type Passage } from "@/lib/evidence";
import { Button } from "@/components/ui/button";
import { pageHead } from "@/lib/page-head";
import { api } from "@/team/api";
import { SkeletonText } from "@/components/ui/skeleton";

type Dataset = "reference" | "web";
type WebJudgment = { case_id: string };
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
  const source = dataset ?? "web";
  const [web, setWeb] = useState<WebJudgment[] | null>(null);
  const [webError, setWebError] = useState(false);
  const [sourceTab, setSourceTab] = useState<StudySourceTab>("relevance");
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

  const referenceCaseExists = nb.cases.some((judgment) => judgment.id === caseId);
  const selectReference = nb.select;
  useEffect(() => {
    if (source === "reference" && nb.ready && caseId && referenceCaseExists)
      selectReference(caseId);
  }, [caseId, nb.ready, referenceCaseExists, selectReference, source]);

  const webCaseId = caseId ?? web?.[0]?.case_id;
  const choices =
    source === "web"
      ? (web ?? []).map((judgment) => judgment.case_id)
      : nb.cases.map((judgment) => judgment.id);
  const currentId = source === "web" ? webCaseId : nb.current.id;
  const currentIndex = choices.findIndex((id) => id === currentId);
  const canBrowse = choices.length > 1 || (choices.length === 1 && currentIndex === -1);
  const previous = canBrowse
    ? choices[currentIndex <= 0 ? choices.length - 1 : currentIndex - 1]
    : undefined;
  const next = canBrowse ? choices[(currentIndex + 1) % choices.length] : undefined;

  const select = (id: string) => {
    void navigate({ search: { dataset: source, caseId: id }, resetScroll: false });
  };

  return (
    <div className="study-main dataset-workspace">
      <div className="dataset-toolbar">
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
      <div className="study-judgment-body">
        <nav className="study-judgment-navigation" aria-label="Browse judgments">
          <Button
            type="button"
            variant="glass"
            size="icon"
            className="study-judgment-previous"
            aria-label="Previous judgment"
            title="Previous judgment"
            disabled={!previous}
            onClick={() => previous && select(previous)}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="glass"
            size="icon"
            className="study-judgment-next"
            aria-label="Next judgment"
            title="Next judgment"
            disabled={!next}
            onClick={() => next && select(next)}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </nav>
        {source === "reference" ? (
          <StudyCase
            key={nb.current.id}
            nb={nb}
            view={view}
            setView={setView}
            sourceTab={sourceTab}
            setSourceTab={setSourceTab}
            layout={summaryLayout}
            setLayout={setSummaryLayout}
          />
        ) : webCaseId ? (
          <TeamWorkspace
            page="detail"
            caseId={webCaseId}
            studyView={view}
            onStudyViewChange={setView}
            sourceTab={sourceTab}
            onSourceTabChange={setSourceTab}
            summaryLayout={summaryLayout}
            onSummaryLayoutChange={setSummaryLayout}
          />
        ) : (
          <StudyPanes
            view={view}
            onViewChange={setView}
            status={
              web === null && !webError ? (
                <SkeletonText title lines={6} label="Loading Web dataset…" />
              ) : (
                <p role="status">
                  {webError ? "Web dataset unavailable." : "No judgments in Web dataset."}
                </p>
              )
            }
          />
        )}
      </div>
    </div>
  );
}
function StudyCase({
  nb,
  view,
  setView,
  sourceTab,
  setSourceTab,
  layout,
  setLayout,
}: {
  nb: ReturnType<typeof useNotebook>;
  view: StudyPane;
  setView: (view: StudyPane) => void;
  sourceTab: StudySourceTab;
  setSourceTab: (tab: StudySourceTab) => void;
  layout: SummaryLayout;
  setLayout: (layout: SummaryLayout) => void;
}) {
  const recordEdit = useJudgmentActivity(nb.ready ? nb.current.id : undefined, true);
  const update = (next: typeof nb.caseState) => {
    if (
      (["de", "fr"] as const).some(
        (language) =>
          JSON.stringify(next.drafts[language].paragraphs) !==
          JSON.stringify(nb.caseState.drafts[language].paragraphs),
      )
    )
      recordEdit();
    nb.update(next);
  };
  const [passages, setPassages] = useState<Passage[]>([]);
  const [proposal, setProposal] = useState<{ text: string; evidence: Passage[] } | null>(null);
  const [message, setMessage] = useState("");
  const lang = layout === "both" ? nb.lang : layout;
  const judgment = nb.current.judgment;
  const source = useMemo(() => judgment?.map((paragraph) => paragraph.text) ?? [], [judgment]);
  const sourceLanguage = nb.current.sourceLanguage ?? "und";
  const { de, fr } = nb.caseState.drafts;
  const covered = useMemo(
    () => coveredSourcePassages(source, sourceLanguage, { de: de.paragraphs, fr: fr.paragraphs }),
    [source, sourceLanguage, de.paragraphs, fr.paragraphs],
  );
  const find = (text: string, summaryLanguage = lang, allowLikely = false) =>
    matches(text, source, sourceLanguage !== summaryLanguage, sourceLanguage, allowLikely);
  const highlight = useStudyHighlight({
    caseId: nb.current.id,
    dataset: "reference",
    texts: { de: nb.caseState.drafts.de.paragraphs, fr: nb.caseState.drafts.fr.paragraphs },
    layout,
    sourceLanguage,
    showSource: () => {
      setView("case");
      setSourceTab("original");
    },
    showSummary: () => {
      setView("notebook");
      setPassages([]);
    },
    message: setMessage,
  });
  const [hl, setHl] = useState<{ id: string; n: number } | null>(null);
  const onSource = (id: string, sentence = false) => {
    setView("case");
    setSourceTab("original");
    setHl((h) => (sentence ? null : { id, n: (h?.n ?? 0) + 1 }));
    requestAnimationFrame(() => {
      const paragraph = document.getElementById(`para-${id}`);
      const target = (sentence && paragraph?.querySelector("mark")) || paragraph;
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };
  const show = (evidence: Passage[]) => {
    highlight.clearContext();
    setPassages(evidence);
    const first = evidence[0];
    if (first) onSource(String(first.index + 1), Boolean(first.quote));
    else setHl(null);
    setMessage(
      first
        ? "Possible source match. Verify the wording in the judgment."
        : "No wording match found in the local judgment.",
    );
  };
  const traceSentence = (sentence: string, language: Lang) => {
    const evidence = find(sentence, language, true).slice(0, 1);
    show(evidence);
    return evidence[0]?.quote;
  };
  const accept = () => {
    if (!proposal?.text.trim()) return;
    const draft = nb.caseState.drafts[lang];
    update({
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
        originalUrl={nb.current.url}
        sourceActions={<HighlightControls highlight={highlight} available={source.length > 0} />}
        source={
          <CasePane
            c={nb.current}
            sourceTab={sourceTab}
            onSourceTabChange={setSourceTab}
            highlight={hl}
            passages={[...passages, ...highlight.selected, ...covered]}
            coveredExcerpts={new Set(covered.map(({ quote }) => quote ?? ""))}
            onSourceCapture={highlight.capture}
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
              update={update}
              onSource={(id) => {
                setPassages([]);
                onSource(id);
              }}
              onEvidence={show}
              onTrace={traceSentence}
              relatedContext={highlight.context}
            >
              <HighlightResults highlight={highlight} />
              {nb.ready && nb.current.status !== "awaiting" && (
                <section
                  className="mt-5 space-y-3 border-t border-border pt-4"
                  aria-label="Source matching"
                >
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
                        <Ui>{"Discard"}</Ui>
                      </Button>
                    </div>
                  )}
                </section>
              )}
            </NotebookPane>
          ) : (
            <>
              <StudySummaryHeader />
              <SkeletonText className="p-8" lines={5} label="Loading notebook…" />
            </>
          )
        }
      />
    </main>
  );
}
