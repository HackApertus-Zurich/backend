import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { api, getUser } from "./api";

type Config = {
  enabled: boolean;
  at: string;
  lookback_mode: "since_last" | "days";
  lookback_days: number;
  summarise_tiers: ReadonlyArray<"high" | "moderate">;
  new_for_days: number;
};

type Run = {
  started: string;
  finished?: string;
  trigger?: string;
  user?: string;
  since?: string;
  window?: [string, string];
  new: string[];
  high: string[];
  moderate: string[];
  summarised: string[];
  error?: string;
  integrity_ok?: boolean;
};

type UpdateInfo = {
  settings: Config;
  next_since: string;
  next_run: string | null;
  last_run: Run | null;
  runs: Run[];
};

const PRESETS = [7, 30, 60];
const TIERS = [
  ["high", "Highly relevant"],
  ["moderate", "Moderate"],
] as const;

const zurichTime = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Zurich",
});
const formatTime = (value?: string | null) => (value ? zurichTime.format(new Date(value)) : "—");

function runStatus(run: Run) {
  if (run.error) return run.error;
  if (!run.finished) return "Running";
  if (run.integrity_ok === false) return "Data integrity check failed";
  if (run.integrity_ok === true) return "Completed · data check passed";
  return "Completed";
}

function DailyWidget({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="daily-widget" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <div className="settings-inset">{children}</div>
    </section>
  );
}

export function DailyUpdate({
  mode,
  running,
  rulingCount,
  notify,
  onSettingsSaved,
  onRunFinished,
}: {
  mode: "status" | "settings";
  running: boolean;
  rulingCount?: number | undefined;
  notify: (text: string) => void;
  onSettingsSaved?: () => void;
  onRunFinished?: () => void;
}) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [draft, setDraft] = useState<Config | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [revision, retry] = useState(0);
  const [pendingRun, setPendingRun] = useState<{ previous: string | undefined } | null>(null);
  const [saving, setSaving] = useState(false);
  const previousRun = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      api
        .get("/api/daily", controller.signal)
        .then((result: UpdateInfo) => {
          if (!controller.signal.aborted) {
            setInfo(result);
            setError(false);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(true);
        });
    void load();
    const timer = window.setInterval(load, 5000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [running, revision]);

  useEffect(() => {
    if (!pendingRun) return;
    if (error || (info && pendingRun.previous !== info.last_run?.started)) setPendingRun(null);
  }, [error, info, pendingRun]);

  useEffect(() => {
    if (!info) return;
    const finished = info.last_run?.started ?? null;
    const changed = previousRun.current !== undefined && previousRun.current !== finished;
    previousRun.current = finished;
    if (changed && finished) onRunFinished?.();
  }, [info, onRunFinished]);

  const checking = running || Boolean(pendingRun);
  const runNow = async () => {
    setPendingRun({ previous: info?.last_run?.started });
    try {
      await api.post("/api/jobs/daily", { user: getUser() });
      notify("Checking the court for new rulings…");
      retry((value) => value + 1);
    } catch (cause) {
      setPendingRun(null);
      notify(cause instanceof Error ? cause.message : "Could not start the update.");
    }
  };

  if (!info) {
    return (
      <section
        id={mode === "settings" ? "daily-update" : undefined}
        className="card"
        aria-label="Daily update"
      >
        <p role="status">
          {error ? "Daily update status is unavailable." : "Loading daily update…"}
        </p>
        {error && (
          <button type="button" className="btn mt-2" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        )}
      </section>
    );
  }

  const cfg = draft ?? info.settings;
  const last = info.last_run;
  const runButton = (
    <button type="button" className="btn" disabled={checking} onClick={() => void runNow()}>
      {checking ? "Checking…" : "Check for new rulings now"}
    </button>
  );

  if (mode === "status") {
    return (
      <section
        className="input-glass row spread my-5 rounded-3xl p-4"
        aria-labelledby="daily-status-title"
      >
        <div>
          <h3 id="daily-status-title">Daily update</h3>
          <p className="muted" role="status">
            {checking
              ? "Fetching, scoring and summarising new rulings…"
              : last
                ? `Last run ${formatTime(last.finished ?? last.started)} · ${last.new.length} new · ${last.high.length} highly relevant · ${last.moderate.length} moderate · ${last.summarised.length} summarised`
                : "No runs yet."}
          </p>
          {last && (
            <p className={last.error || last.integrity_ok === false ? "badge-warn" : "faint"}>
              {runStatus(last)}
            </p>
          )}
          <p className="faint">
            {info.settings.enabled
              ? `Next run ${formatTime(info.next_run)} · Zurich time`
              : "Automatic updates are off."}{" "}
            <Link className="underline" to="/settings" hash="daily-update">
              Change schedule
            </Link>
          </p>
        </div>
        {runButton}
      </section>
    );
  }

  function change<K extends keyof Config>(key: K, value: Config[K]) {
    setDraft({ ...cfg, [key]: value });
  }

  function pick(days?: number) {
    setCustom(null);
    setDraft({
      ...cfg,
      lookback_mode: days ? "days" : "since_last",
      lookback_days: days ?? cfg.lookback_days,
    });
  }

  const sinceLast = cfg.lookback_mode === "since_last";
  const customDays =
    custom ?? (!sinceLast && !PRESETS.includes(cfg.lookback_days) ? String(cfg.lookback_days) : "");
  const valid =
    Boolean(cfg.at) &&
    cfg.new_for_days >= 1 &&
    cfg.new_for_days <= 60 &&
    (sinceLast ||
      (Number.isInteger(cfg.lookback_days) &&
        cfg.lookback_days >= 1 &&
        cfg.lookback_days <= 365 &&
        (custom === null || Boolean(custom))));
  const dirty = JSON.stringify(cfg) !== JSON.stringify(info.settings);

  const save = async () => {
    if (!dirty || !valid) return;
    setSaving(true);
    try {
      const result: UpdateInfo = await api.put("/api/daily/settings", { ...cfg, user: getUser() });
      setInfo(result);
      setDraft(null);
      setCustom(null);
      notify("Daily update settings saved.");
      onSettingsSaved?.();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : "Could not save daily update settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      id="daily-update"
      className="card settings-card"
      aria-labelledby="daily-settings-title"
    >
      <div className="row spread">
        <div>
          <h2 id="daily-settings-title">Daily update</h2>
          <p className="muted">
            Schedule checks for newly published court rulings and choose which results to summarise
            automatically.
          </p>
        </div>
        <label className="row">
          <input
            type="checkbox"
            checked={cfg.enabled}
            onChange={(event) => change("enabled", event.target.checked)}
          />
          Automatic daily check
        </label>
      </div>
      <div className="settings-columns">
        <DailyWidget title="Run time (Zurich)">
          <input
            aria-label="Daily run time in Zurich"
            type="time"
            value={cfg.at}
            disabled={!cfg.enabled}
            onChange={(event) => change("at", event.target.value)}
          />
          <p className="faint">
            {info.settings.enabled
              ? `Next scheduled run: ${formatTime(info.next_run)}`
              : "Automatic updates are off."}
          </p>
        </DailyWidget>
        <DailyWidget title="Look back by publication date">
          <div className="row">
            <button
              type="button"
              className={`btn sm ${sinceLast ? "active" : ""}`}
              aria-pressed={sinceLast}
              onClick={() => pick()}
            >
              Since last successful run
            </button>
            {PRESETS.map((days) => {
              const active = !sinceLast && custom === null && cfg.lookback_days === days;
              return (
                <button
                  key={days}
                  type="button"
                  className={`btn sm ${active ? "active" : ""}`}
                  aria-pressed={active}
                  onClick={() => pick(days)}
                >
                  {days} days
                </button>
              );
            })}
          </div>
          <label className="row">
            Custom days
            <input
              className="w-24"
              type="number"
              min={1}
              max={365}
              value={customDays}
              onChange={(event) => {
                const value = event.target.value;
                setCustom(value);
                setDraft({ ...cfg, lookback_mode: "days", lookback_days: Number(value) });
              }}
            />
          </label>
          <p className="faint">
            {info.settings.enabled ? "The next check" : "A manual check"} covers publications since{" "}
            {info.next_since}.
          </p>
        </DailyWidget>
        <DailyWidget title="Summarise automatically">
          {TIERS.map(([tier, label]) => (
            <label key={tier} className="row">
              <input
                type="checkbox"
                checked={cfg.summarise_tiers.includes(tier)}
                onChange={(event) => {
                  change(
                    "summarise_tiers",
                    event.target.checked
                      ? [...cfg.summarise_tiers, tier]
                      : cfg.summarise_tiers.filter((item) => item !== tier),
                  );
                }}
              />
              {label}
            </label>
          ))}
        </DailyWidget>
        <DailyWidget title="Mark as new">
          <label className="row">
            <span>Number of days</span>
            <input
              type="number"
              className="w-24"
              min={1}
              max={60}
              value={cfg.new_for_days || ""}
              onChange={(event) => change("new_for_days", Number(event.target.value))}
            />
          </label>
          <p className={last?.integrity_ok === false ? "badge-warn" : "faint"}>
            {last?.integrity_ok === true
              ? "Last data check passed."
              : last?.integrity_ok === false
                ? "Last data check found issues."
                : "Data integrity is checked after every run."}
            {rulingCount !== undefined && ` ${rulingCount.toLocaleString("en-GB")} stored rulings.`}
          </p>
        </DailyWidget>
      </div>
      <div className="row spread">
        <p className="faint" role="status">
          {dirty ? "Unsaved changes" : ""}
        </p>
        <div className="row">
          {runButton}
          <button
            type="button"
            className="btn primary"
            disabled={!dirty || !valid || saving}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save daily settings"}
          </button>
        </div>
      </div>
      <h3 className="settings-subheading">Recent runs</h3>
      {info.runs.length ? (
        <div className="overflow-x-auto">
          <table className="mini">
            <thead>
              <tr>
                <th>Run</th>
                <th>Published since</th>
                <th className="num">New</th>
                <th className="num">Highly relevant</th>
                <th className="num">Moderate</th>
                <th className="num">Summarised</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {info.runs.map((run) => (
                <tr key={run.started}>
                  <td>
                    {formatTime(run.started)}
                    {run.trigger === "manual" ? ` · Manual${run.user ? ` (${run.user})` : ""}` : ""}
                  </td>
                  <td>{run.since ?? run.window?.join(" – ") ?? "—"}</td>
                  <td className="num">{run.new.length}</td>
                  <td className="num">{run.high.length}</td>
                  <td className="num">{run.moderate.length}</td>
                  <td className="num">{run.summarised.length}</td>
                  <td className={run.error || run.integrity_ok === false ? "badge-warn" : ""}>
                    {runStatus(run)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="faint">No runs yet.</p>
      )}
    </section>
  );
}
