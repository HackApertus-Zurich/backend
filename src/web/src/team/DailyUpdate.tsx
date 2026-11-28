import { Ui } from "@/lib/ui-language";
import { useEffect, useId, useState, type ReactNode } from "react";
import { api, getUser } from "./api";
import { SkeletonText } from "@/components/ui/skeleton";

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
  running,
  rulingCount,
  notify,
  onSettingsSaved,
}: {
  running: boolean;
  rulingCount?: number | undefined;
  notify: (text: string) => void;
  onSettingsSaved?: () => void;
}) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [draft, setDraft] = useState<Config | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [revision, retry] = useState(0);
  const [pendingRun, setPendingRun] = useState<{ previous: string | undefined } | null>(null);
  const [saving, setSaving] = useState(false);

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
      <section id="daily-update" className="card" aria-label="Daily update">
        {error ? (
          <p role="status">Daily update status is unavailable.</p>
        ) : (
          <SkeletonText title lines={2} label="Loading daily update…" />
        )}
        {error && (
          <button type="button" className="btn mt-2" onClick={() => retry((n) => n + 1)}>
            <Ui>{"Retry"}</Ui>
          </button>
        )}
      </section>
    );
  }

  const cfg = draft ?? info.settings;
  const last = info.last_run;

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
          <h2 id="daily-settings-title">
            <Ui>{"Daily update"}</Ui>
          </h2>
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
          <Ui>{"Automatic daily check"}</Ui>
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
              <Ui>{"Since last successful run"}</Ui>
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
                  {days} <Ui>{"days"}</Ui>
                </button>
              );
            })}
          </div>
          <label className="row">
            <Ui>{"Custom days"}</Ui>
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
            <span>
              <Ui>{"Number of days"}</Ui>
            </span>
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
        <button
          type="button"
          className="btn primary"
          disabled={!dirty || !valid || saving}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save daily settings"}
        </button>
      </div>
      <div className="row spread settings-subheading">
        <h3>
          <Ui>{"Recent runs"}</Ui>
        </h3>
        <button
          type="button"
          className="btn primary"
          disabled={checking}
          onClick={() => void runNow()}
        >
          {checking ? "Checking…" : "Update now"}
        </button>
      </div>
      {checking && (
        <p className="muted" role="status">
          <Ui>{"Fetching, scoring and summarising new rulings…"}</Ui>
        </p>
      )}
      {info.runs.length ? (
        <div className="overflow-x-auto">
          <table className="mini">
            <thead>
              <tr>
                <th>
                  <Ui>{"Run"}</Ui>
                </th>
                <th>
                  <Ui>{"Published since"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"New"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"Highly relevant"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"Moderate"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"Summarised"}</Ui>
                </th>
                <th>
                  <Ui>{"Status"}</Ui>
                </th>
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
        <p className="faint">
          <Ui>{"No runs yet."}</Ui>
        </p>
      )}
    </section>
  );
}
