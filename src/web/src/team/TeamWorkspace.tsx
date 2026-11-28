import type { StudySourceTab } from "@/components/StudySourceTabs";
import type { SummaryLayout } from "@/components/StudySummary";
import type { StudyPane } from "@/components/StudyPanes";
import { BackdropSettings } from "@/components/BackdropSettings";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { api } from "./api";
import AddRuling from "./views/AddRuling";
import Detail from "./views/Detail";
import Evaluation from "./views/Evaluation";
import Settings from "./views/Settings";
import Triage, { HistoricalTriage } from "./views/Triage";
import { DailyUpdate } from "./DailyUpdate";
import "./styles.css";

type TeamStatus = {
  model: string;
  mock: boolean;
  rulings: number;
  summaries: number;
  jobs: Record<string, { running: boolean; log: string[] }>;
};
type TeamPage = "triage" | "detail" | "intake" | "settings" | "evaluation";

export function TeamWorkspace({
  page,
  renderToolbar,
  caseId = "",
  query = "",
  historical = false,
  historicalSort = "relevance",
  historicalStatus = "All",
  studyView = "notebook",
  onStudyViewChange,
  sourceTab = "relevance",
  onSourceTabChange,
  summaryLayout = "both",
  onSummaryLayoutChange,
}: {
  page: TeamPage;
  renderToolbar?: (modelStatus: string) => ReactNode;
  caseId?: string;
  query?: string;
  historical?: boolean;
  historicalSort?: "relevance" | "decision" | "publication";
  historicalStatus?: string;
  studyView?: StudyPane;
  onStudyViewChange?: (view: StudyPane) => void;
  sourceTab?: StudySourceTab;
  onSourceTabChange?: (tab: StudySourceTab) => void;
  summaryLayout?: SummaryLayout;
  onSummaryLayoutChange?: (layout: SummaryLayout) => void;
}) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<TeamStatus | null>(null);
  const [connection, setConnection] = useState<"connecting" | "ready" | "unavailable">(
    "connecting",
  );
  const [message, notify] = useState("");
  const [ready, setReady] = useState(false);
  const [settingsRevision, setSettingsRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setReady(true);
    const load = async () => {
      try {
        const next = await api.get("/api/status");
        if (active) {
          setStatus(next);
          setConnection("ready");
        }
      } catch {
        if (active) setConnection("unavailable");
      }
    };
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => notify(""), 7000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const openCase = (id: string) => void navigate({ to: "/study", search: { caseId: id } });

  const modelStatus =
    connection === "unavailable"
      ? "Team backend unavailable"
      : status
        ? `${status.mock ? "Offline model" : status.model} · ${status.rulings.toLocaleString("en-GB")} judgments · ${status.summaries} summaries`
        : "Connecting to the team backend…";

  const session = (
    <p className="faint" role="status">
      {modelStatus}
    </p>
  );

  const workspace = (
    <main
      className={`team-workspace${page === "settings" ? " settings-workspace" : ""}${page === "detail" ? " study-workspace" : ""}`}
      aria-label={page === "settings" ? "Settings" : undefined}
    >
      {page === "intake" && <header className="team-toolbar input-glass">{session}</header>}

      {page === "settings" && (
        <>
          <div className="settings-session">{session}</div>
          <div className="settings-layout">
            <nav className="settings-nav input-glass" aria-label="Settings sections">
              <a href="#appearance">Appearance</a>
              <a href="#daily-update">Daily update</a>
              <a href="#relevance-settings">Relevance &amp; style</a>
              <a href="#model-instructions">Model instructions</a>
              <a href="#settings-history">Change history</a>
            </nav>
            <div className="settings-sections">
              <BackdropSettings />
              <DailyUpdate
                running={Boolean(status?.jobs["daily"]?.running)}
                rulingCount={status?.rulings}
                notify={notify}
                onSettingsSaved={() => setSettingsRevision((n) => n + 1)}
              />
              {ready && <Settings notify={notify} dailySettingsRevision={settingsRevision} />}
            </div>
          </div>
        </>
      )}
      {page === "triage" && historical && (
        <HistoricalTriage
          caseId={caseId}
          query={query}
          sort={historicalSort}
          status={historicalStatus}
        />
      )}
      {ready && (
        <>
          {page === "triage" && !historical && (
            <Triage
              key={JSON.stringify([caseId, query])}
              status={status}
              notify={notify}
              onOpen={openCase}
              caseId={caseId}
              query={query}
            />
          )}
          {page === "intake" && <AddRuling notify={notify} onOpen={openCase} />}
          {page === "evaluation" && <Evaluation status={status} notify={notify} />}
        </>
      )}
      {page === "detail" && (
        <>
          <Detail
            key={caseId}
            caseId={caseId}
            notify={notify}
            view={studyView}
            setView={onStudyViewChange}
            sourceTab={sourceTab}
            setSourceTab={onSourceTabChange}
            layout={summaryLayout}
            setLayout={onSummaryLayoutChange}
          />
          <div className="team-toolbar input-glass mt-5">{session}</div>
        </>
      )}
      {message && (
        <p className="toast" role="status" onClick={() => notify("")}>
          {message}
        </p>
      )}
    </main>
  );

  return (
    <>
      {renderToolbar?.(modelStatus)}
      {workspace}
    </>
  );
}
