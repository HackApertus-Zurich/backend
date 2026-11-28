import { Ui } from "@/lib/ui-language";
import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { JudgmentUsers, type JudgmentUser } from "@/components/JudgmentUsers";
import { Button } from "@/components/ui/button";
import { useNotebook, type NotebookActivity } from "@/lib/use-notebook";
import { pageHead } from "@/lib/page-head";
import { api } from "@/team/api";

type PlatformEvent = {
  id: number;
  ts: string;
  kind: string;
  case_id: string | null;
  user: string | null;
  job: string | null;
};

type OpenedJudgment = {
  case_id: string;
  dataset: "web" | "reference";
  users?: JudgmentUser[];
  title: string | null;
};

type RankedJudgment = {
  case_id: string;
  publication_date: string | null;
};

type DashboardActivity = {
  published_days?: Record<string, number>;
  latest?: OpenedJudgment[];
  today: string;
  new_days: number;
  new_count: number;
  attention_ids: string[];
  events: PlatformEvent[];
};

const eventLabels: Record<string, string> = {
  judgment_read: "Judgment viewed",
  reference_summary_edit: "Reference summary edited",
  ruling_added: "Judgment added",
  ruling_updated: "Judgment updated",
  ruling_scored: "Relevance scored",
  summary_generated: "Summary generated",
  summary_edit: "Summary edited",
  summary_approve: "Summary approved",
  relevance_override: "Relevance changed",
  review: "Review submitted",
  settings: "Settings changed",
  daily_settings: "Daily update settings changed",
  marked_read: "Marked as read",
  saved_to_study: "Saved to study",
  review_undone: "Review undone",
  notebook_updated: "Notebook updated",
  notebook_added: "Judgment added to notebook",
};

const zurichDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" });
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const dayFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "full", timeZone: "UTC" });
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Zurich",
});

export const Route = createFileRoute("/")({
  head: () => pageHead("Dashboard", "New judgments, review queues and recent platform activity."),
  component: Dashboard,
});

function Dashboard() {
  const notebook = useNotebook();
  const activity = useQuery({
    queryKey: ["dashboard-activity"],
    queryFn: ({ signal }): Promise<DashboardActivity> => api.get("/api/dashboard/activity", signal),
    refetchInterval: 30_000,
  });
  const daily = useQuery({
    queryKey: ["dashboard-daily-imports"],
    queryFn: ({ signal }): Promise<{ new_count: number; settings: { new_for_days: number } }> =>
      api.get("/api/daily", signal),
    enabled: activity.isError && !activity.data,
    refetchInterval: 30_000,
  });
  const rulings = useQuery({
    queryKey: ["ranked-rulings"],
    queryFn: ({ signal }): Promise<RankedJudgment[]> => api.get("/api/rulings", signal),
    refetchInterval: 30_000,
  });
  const pending =
    notebook.ready && rulings.data
      ? rulings.data.filter((ruling) => notebook.status(ruling.case_id) === "Pending").length
      : undefined;

  const rankedPublished: Record<string, number> = {};
  for (const { publication_date } of rulings.data ?? []) {
    if (publication_date)
      rankedPublished[publication_date] = (rankedPublished[publication_date] ?? 0) + 1;
  }
  const latest = activity.data?.latest;
  const referenceTitles = new Map(notebook.cases.map((judgment) => [judgment.id, judgment.title]));
  const counts = activity.data?.published_days ?? rankedPublished;
  const coverage = activity.data?.published_days ? "full" : rulings.data ? "ranked" : "unavailable";

  return (
    <main className="dashboard-overview">
      <h1 className="sr-only">
        <Ui>{"Dashboard"}</Ui>
      </h1>
      <nav aria-label="Judgment status" className="dashboard-status">
        <Link to="/list" search={{ source: "team" }}>
          <strong>{activity.data?.new_count ?? daily.data?.new_count ?? "—"}</strong>
          <span>
            <Ui>{"New judgments"}</Ui>
          </span>
          {activity.data ? (
            <small>
              Last {activity.data.new_days} <Ui>{"days"}</Ui>
            </small>
          ) : (
            daily.data && (
              <small>
                Daily imports · last {daily.data.settings.new_for_days} <Ui>{"days"}</Ui>
              </small>
            )
          )}
        </Link>
        <Link to="/go" search={{ dataset: "web" }}>
          <strong>{pending ?? "—"}</strong>
          <span>
            <Ui>{"Ready in On the go"}</Ui>
          </span>
          <small>
            <Ui>{"Web dataset"}</Ui>
          </small>
        </Link>
        <Link to="/list" search={{ source: "team", attention: true }}>
          <strong>{activity.data?.attention_ids.length ?? "—"}</strong>
          <span>
            <Ui>{"Needs human attention"}</Ui>
          </span>
          <small>
            <Ui>{"Relevant drafts or disputed cases"}</Ui>
          </small>
        </Link>
      </nav>

      <div className="dashboard-panels">
        <section className="output-paper dashboard-panel" aria-labelledby="arrivals-heading">
          <h2 id="arrivals-heading" className="text-xl font-semibold">
            <Ui>{"Judgment calendar"}</Ui>
          </h2>
          <ArrivalCalendar
            today={activity.data?.today ?? zurichDay.format(new Date())}
            counts={counts}
            coverage={coverage}
          />
          {coverage === "unavailable" && (
            <ActivityStatus loading={activity.isPending} onRetry={() => void activity.refetch()} />
          )}
        </section>
        <section className="output-paper dashboard-panel" aria-labelledby="latest-heading">
          <h2 id="latest-heading" className="text-xl font-semibold">
            <Ui>{"Recently opened judgments"}</Ui>
          </h2>
          {latest?.length ? (
            <ol className="mt-2 divide-y divide-border">
              {latest.map((judgment) => {
                const title =
                  judgment.dataset === "reference"
                    ? (referenceTitles.get(judgment.case_id) ?? judgment.title)
                    : judgment.title;
                return (
                  <li key={judgment.case_id}>
                    <Link
                      to="/study"
                      search={{ dataset: judgment.dataset, caseId: judgment.case_id }}
                      className="flex min-w-0 items-center gap-2 py-2 text-sm hover:underline"
                    >
                      <span className="shrink-0 font-mono text-xs">{judgment.case_id}</span>
                      {title && (
                        <span className="min-w-0 truncate font-medium" title={title}>
                          {title}
                        </span>
                      )}
                    </Link>
                    <div className="pb-2">
                      <JudgmentUsers users={judgment.users} />
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : latest ? (
            <p className="mt-3 text-sm text-muted-foreground">
              <Ui>{"No opened judgments recorded yet."}</Ui>
            </p>
          ) : (
            <ActivityStatus loading={rulings.isPending} onRetry={() => void rulings.refetch()} />
          )}
        </section>
        <Link to="/go" search={{ dataset: "web" }} className="dark-discovery dashboard-discovery">
          <div>
            <h2 className="text-3xl font-medium tracking-tight">
              <Ui>{"Find your next case"}</Ui>
            </h2>
            <p className="mt-2 text-sm text-inverse-muted">
              <Ui>{"Swipe through ranked judgments"}</Ui>
            </p>
          </div>
          <ArrowUpRight className="size-6 shrink-0" aria-hidden="true" />
        </Link>
        <section className="output-paper dashboard-panel" aria-labelledby="activity-heading">
          <ActivityDialog local={notebook.activity} />
          {!activity.data && (
            <ActivityStatus loading={activity.isPending} onRetry={() => void activity.refetch()} />
          )}
          <RecentActivity
            server={activity.data?.events ?? []}
            local={notebook.activity}
            loaded={Boolean(activity.data)}
          />
        </section>
      </div>
    </main>
  );
}

function ActivityStatus({ loading, onRetry }: { loading: boolean; onRetry: () => void }) {
  return (
    <div className="mt-4 flex items-center gap-3 text-sm text-muted-foreground" role="status">
      <Ui>{loading ? "Loading platform activity…" : "Platform activity unavailable."}</Ui>
      {!loading && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <Ui>{"Retry"}</Ui>
        </Button>
      )}
    </div>
  );
}

function ArrivalCalendar({
  today,
  counts,
  coverage,
}: {
  today: string;
  counts: Record<string, number>;
  coverage: "full" | "ranked" | "unavailable";
}) {
  const [monthOffset, setMonthOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState(today);
  const todayDate = new Date(today);
  const year = todayDate.getUTCFullYear();
  const month = todayDate.getUTCMonth() + monthOffset;
  const start = new Date(Date.UTC(year, month, 1));
  const precedingMonth = Object.keys(counts)
    .map((day) => day.slice(0, 7))
    .filter((key) => key < start.toISOString().slice(0, 7))
    .sort()
    .at(-1);
  const precedingDate = precedingMonth ? new Date(`${precedingMonth}-01`) : null;
  const blanks = (start.getUTCDay() + 6) % 7;
  const days = Array.from(
    { length: new Date(Date.UTC(year, month + 1, 0)).getUTCDate() },
    (_, index) => {
      const date = new Date(Date.UTC(year, month, index + 1));
      const key = date.toISOString().slice(0, 10);
      return { date, key, count: counts[key] ?? (coverage === "full" ? 0 : null) };
    },
  );
  const total = days.reduce((sum, day) => sum + (day.count ?? 0), 0);
  const activeDays = days.filter((day) => (day.count ?? 0) > 0).length;
  const peak = Math.max(1, ...days.map((day) => day.count ?? 0));
  const selection = days.find((day) => day.key === selectedDay);
  const moveMonth = (offset: number) => {
    setMonthOffset(offset);
    setSelectedDay(offset === 0 ? today : "");
  };

  return (
    <div className="mt-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-medium" aria-live="polite">
            {monthFormat.format(start)}
          </p>
          <p className="text-xs text-muted-foreground">
            {coverage === "full" &&
              `${total} on ${activeDays} ${activeDays === 1 ? "day" : "days"}`}
            {coverage === "ranked" &&
              `${total} on ${activeDays} ${activeDays === 1 ? "day" : "days"} · ranked judgments only`}
            {coverage === "unavailable" && "Counts unavailable"}
          </p>
        </div>
        <div className="flex gap-1">
          <Button
            size="icon"
            variant="outline"
            aria-label="Previous month"
            onClick={() => moveMonth(monthOffset - 1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Next month"
            disabled={monthOffset === 0}
            onClick={() => moveMonth(monthOffset + 1)}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
      {precedingDate && precedingDate.getTime() < Date.UTC(year, month - 1, 1) && (
        <Button
          size="sm"
          variant="link"
          className="mt-1 px-0"
          onClick={() =>
            moveMonth(
              (precedingDate.getUTCFullYear() - year) * 12 +
                precedingDate.getUTCMonth() -
                todayDate.getUTCMonth(),
            )
          }
        >
          Previous month with judgments · {monthFormat.format(precedingDate)}
        </Button>
      )}
      <div className="mt-4 grid grid-cols-7 gap-1 text-center">
        {weekdays.map((day) => (
          <span key={day} className="py-1 text-xs text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={i} aria-hidden="true" />
        ))}
        {days.map(({ date, key, count }) => {
          const shade = count ? Math.ceil(Math.sqrt(count / peak) * 5) : 0;
          const label = `${dayFormat.format(date)}, ${count === null ? "count unavailable" : `${count} added`}`;
          return (
            <button
              key={key}
              type="button"
              className="arrival-day"
              data-shade={shade}
              aria-label={label}
              title={label}
              aria-current={key === today ? "date" : undefined}
              aria-pressed={key === selectedDay}
              onClick={() => setSelectedDay(key)}
            >
              {date.getUTCDate()}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <p aria-live="polite">
          {selection
            ? `${dayFormat.format(selection.date)} · ${selection.count === null ? "Count unavailable" : `${selection.count} added`}`
            : "Select a day for its count"}
        </p>
        <div className="flex items-center gap-1.5" aria-label="Darker means more judgments">
          <span>
            <Ui>{"Fewer"}</Ui>
          </span>
          {[0, 1, 2, 3, 4, 5].map((shade) => (
            <span
              key={shade}
              className="arrival-day size-2.5"
              data-shade={shade}
              aria-hidden="true"
            />
          ))}
          <span>
            <Ui>{"More"}</Ui>
          </span>
        </div>
      </div>
    </div>
  );
}

type ActivityPage = { events: PlatformEvent[]; next_before: number | null };

function activityPage(
  before: number | null,
  limit: number,
  signal?: AbortSignal,
): Promise<ActivityPage> {
  const search = new URLSearchParams({ limit: String(limit) });
  if (before !== null) search.set("before", String(before));
  return api.get(`/api/activity?${search}`, signal);
}

function activityEntries(server: PlatformEvent[], local: NotebookActivity[]) {
  return [
    ...server.map((event) => ({
      key: `team-${event.id}`,
      when: new Date(event.ts),
      label: event.job
        ? `${event.job === "daily" ? "Daily update" : event.job.replaceAll("_", " ")} ${event.kind.slice(4)}`
        : (eventLabels[event.kind] ?? event.kind.replaceAll("_", " ")),
      caseId: event.case_id,
      context: event.user,
    })),
    ...local.map((event, index) => ({
      key: `local-${event.at}-${index}`,
      when: new Date(event.at),
      label: eventLabels[event.kind] ?? event.kind.replaceAll("_", " "),
      caseId: event.caseId,
      context: "On this device",
    })),
  ].sort((a, b) => b.when.getTime() - a.when.getTime());
}

function ActivityRows({ entries }: { entries: ReturnType<typeof activityEntries> }) {
  return (
    <ol className="mt-3 divide-y divide-border">
      {entries.map((event) => (
        <li
          key={event.key}
          className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 py-2 text-xs"
        >
          <span className="font-medium first-letter:uppercase">
            <Ui>{event.label}</Ui>
          </span>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <time dateTime={event.when.toISOString()}>{timeFormat.format(event.when)}</time>
            {event.caseId && <span className="font-mono">{event.caseId}</span>}
            {event.context && <span>{event.context}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

function RecentActivity({
  server,
  local,
  loaded,
}: {
  server: PlatformEvent[];
  local: NotebookActivity[];
  loaded: boolean;
}) {
  const entries = activityEntries(server, local);
  return entries.length ? (
    <ActivityRows entries={entries.slice(0, 4)} />
  ) : (
    loaded && (
      <p className="mt-3 text-sm text-muted-foreground">
        <Ui>{"No recorded events."}</Ui>
      </p>
    )
  );
}

function csvCell(value: string | undefined | null) {
  const text = value ?? "";
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}

function ActivityDialog({ local }: { local: NotebookActivity[] }) {
  const [open, setOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const log = useInfiniteQuery({
    queryKey: ["activity-log"],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam, signal }) => activityPage(pageParam, 60, signal),
    getNextPageParam: (page) => page.next_before ?? undefined,
    enabled: open,
  });
  const entries = activityEntries(log.data?.pages.flatMap(({ events }) => events) ?? [], local);

  const exportCsv = async () => {
    setExporting(true);
    setExportError(false);
    try {
      const all: PlatformEvent[] = [];
      let before: number | null = null;
      do {
        const page = await activityPage(before, 250);
        all.push(...page.events);
        before = page.next_before;
      } while (before !== null);
      const lines = [
        ["Timestamp (UTC)", "Event", "Case number", "User or device"],
        ...activityEntries(all, local).map((entry) => [
          entry.when.toISOString(),
          entry.label,
          entry.caseId,
          entry.context,
        ]),
      ];
      const blob = new Blob(
        ["\uFEFF", lines.map((line) => line.map(csvCell).join(",")).join("\r\n")],
        {
          type: "text/csv;charset=utf-8",
        },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "activity-log.csv";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <h2 id="activity-heading" className="text-base font-semibold">
        <DialogTrigger asChild>
          <button
            type="button"
            className="flex w-full cursor-pointer items-center justify-between gap-2 text-left hover:underline"
          >
            <Ui>{"Recent activity"}</Ui> <ArrowUpRight className="size-4" aria-hidden="true" />
          </button>
        </DialogTrigger>
      </h2>
      <DialogContent className="flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl flex-col rounded-2xl">
        <DialogTitle>
          <Ui>{"Activity log"}</Ui>
        </DialogTitle>
        <DialogDescription>
          <Ui>{"Platform events and personal activity on this device."}</Ui>
        </DialogDescription>
        <div className="flex min-h-0 flex-col overflow-y-auto">
          {log.isPending && (
            <p role="status" className="text-sm">
              <Ui>{"Loading activity…"}</Ui>
            </p>
          )}
          {log.isError && (
            <p role="alert" className="text-sm">
              <Ui>{"Some platform activity could not be loaded."}</Ui>
            </p>
          )}
          {entries.length > 0 && <ActivityRows entries={entries} />}
          {log.isSuccess && entries.length === 0 && (
            <p className="text-sm">
              <Ui>{"No recorded events."}</Ui>
            </p>
          )}
          {log.hasNextPage && (
            <Button
              size="sm"
              variant="outline"
              className="mt-2 self-start"
              disabled={log.isFetchingNextPage}
              onClick={() => void log.fetchNextPage()}
            >
              {log.isFetchingNextPage ? "Loading…" : "Load older events"}
            </Button>
          )}
          {log.isError && !log.hasNextPage && (
            <Button
              size="sm"
              variant="outline"
              className="mt-2 self-start"
              onClick={() => void log.refetch()}
            >
              <Ui>{"Retry"}</Ui>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {exportError && (
            <p role="alert" className="text-sm">
              <Ui>{"Could not export the complete log."}</Ui>
            </p>
          )}
          <Button size="sm" disabled={exporting} onClick={() => void exportCsv()}>
            {exporting ? "Exporting…" : "Download CSV for Excel"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
