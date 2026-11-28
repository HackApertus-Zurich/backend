import type { StudySourceTab } from "@/components/StudySourceTabs";
import type { SummaryLayout } from "@/components/StudySummary";
import type { StudyPane } from "@/components/StudyPanes";
import { BackdropSettings } from "@/components/BackdropSettings";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { api, getUser, setUser } from "./api";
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
  const [user, setName] = useState("");
  const [ready, setReady] = useState(false);
  const [runRevision, setRunRevision] = useState(0);
  const [settingsRevision, setSettingsRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setName(getUser());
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

  const session = (
    <div className="row team-session">
      <p className="faint" role="status">
        {connection === "unavailable"
          ? "Team backend unavailable"
          : status
            ? `${status.mock ? "Offline model" : status.model} · ${status.rulings.toLocaleString("en-GB")} judgments · ${status.summaries} summaries`
            : "Connecting to the team backend…"}
      </p>
      {page !== "settings" && (
        <label className="who" title="Used in the history of reviews and edits">
          Reviewer name
          <input
            value={user}
            autoComplete="name"
            onChange={(event) => {
              setName(event.target.value);
              setUser(event.target.value);
            }}
          />
        </label>
      )}
    </div>
  );

  return (
    <main
      className={`team-workspace${page === "settings" ? " settings-workspace" : ""}${page === "detail" ? " study-workspace" : ""}`}
      aria-label={page === "settings" ? "Settings" : undefined}
    >
      {page !== "settings" && page !== "detail" && (
        <header className="team-toolbar input-glass">
          {page === "triage" && (
            <div className="row">
              <label className="row">
                Judgment source
                <select
                  value={historical ? "local" : "team"}
                  onChange={(event) => {
                    const source = event.target.value === "local" ? "local" : "team";
                    void navigate({
                      to: "/list",
                      search: { source, ...(query ? { q: query } : {}) },
                    });
                  }}
                >
                  <option value="team">Web dataset</option>
                  <option value="local">Reference data set</option>
                </select>
              </label>
              <Link className="btn" to="/evaluation">
                Evaluation
              </Link>
            </div>
          )}
          {session}
        </header>
      )}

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
                mode="settings"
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
          {page === "triage" && !historical && !caseId && (
            <DailyUpdate
              mode="status"
              running={Boolean(status?.jobs["daily"]?.running)}
              notify={notify}
              onRunFinished={() => setRunRevision((n) => n + 1)}
            />
          )}
          {page === "triage" && !historical && (
            <Triage
              key={JSON.stringify([caseId, query])}
              status={status}
              notify={notify}
              onOpen={openCase}
              caseId={caseId}
              query={query}
              runRevision={runRevision}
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
}
