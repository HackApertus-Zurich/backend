import React, { memo, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Search,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { findHistoricalJudgments } from "@/lib/judgment-search";
import { reviewStatuses, useNotebook } from "@/lib/use-notebook";
import { api, WINDOWS, fmtDate } from "../api.js";
import { ScoreBar, TierChip } from "../components.jsx";
import { VerifiedBadge } from "../explain.jsx";

const COLS = [
  ["case_id", "Ruling"],
  ["decision_date", "Decided"],
  ["publication_date", "Published"],
  ["score", "Score"],
  ["tier", "Relevance"],
  ["reason", "Reason"],
  ["summary_status", "Summary"],
];
const TIER_ORDER = { high: 0, moderate: 1, low: 2 };
const PAGE = 60;
const cache = {}; // window -> rows, so switching quarters back is instant

const METRIC_GROUPS = [
  [
    "Overview",
    [
      ["all", "All"],
      ["new", "New"],
    ],
  ],
  [
    "Relevance",
    [
      ["high", "High"],
      ["moderate", "Moderate"],
      ["low", "Low"],
    ],
  ],
  [
    "Review",
    [
      ["edge", "Edge cases"],
      ["study", "To study"],
      ["checked", "Checked", "Checked or approved summary"],
      [
        "audit",
        "Label audit",
        "Highly relevant but not on Suva's list (only in quarters Suva has labelled)",
      ],
    ],
  ],
];

function summaryTone(ruling) {
  if (ruling.disputed) return "disputed";
  if (!ruling.summary_status) return null;
  if (ruling.summary_status === "approved") return "approved";
  return ruling.verified ? "checked" : "pending";
}

function SummaryStatus({ ruling }) {
  const tone = summaryTone(ruling);
  if (!tone) return null;

  const label = {
    disputed: "A reviewer raised an objection",
    approved: "Summary approved by a user",
    checked: "Draft passed automatic checks",
    pending: "Draft awaiting review",
  }[tone];

  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className="ruling-summary-status"
            data-tone={tone}
            role="img"
            aria-label={label}
            tabIndex={0}
          >
            {tone === "approved" ? (
              <span className="ruling-approved-icon" aria-hidden="true">
                <CircleCheck size={18} />
                <CircleCheck size={18} />
              </span>
            ) : tone === "checked" ? (
              <CircleCheck size={20} aria-hidden="true" />
            ) : (
              <CircleAlert size={20} aria-hidden="true" />
            )}
          </span>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

const Row = memo(function Row({ r, onOpen, historical = false, toStudy = false }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();

  return (
    <>
      <tr className="r" onClick={() => onOpen(r.case_id)}>
        <td className="c-case">
          <div className="case">
            <a
              href={
                historical
                  ? "/study?dataset=reference"
                  : `/study?caseId=${encodeURIComponent(r.case_id)}`
              }
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                  event.stopPropagation();
                  return;
                }
                event.preventDefault();
                event.stopPropagation();
                onOpen(r.case_id);
              }}
            >
              {r.case_id}
            </a>
            {r.is_new && (
              <span className="new-ruling" title="Arrived with a recent daily update">
                New
              </span>
            )}
          </div>
          <div className="faint">
            {historical ? r.subject : r.legal_field || r.language?.toUpperCase() || ""}
          </div>
          {r.suva_party && <span className="tag">Suva is party</span>}
        </td>
        <td className="c-dec">{fmtDate(r.decision_date)}</td>
        <td className="c-pub">{fmtDate(r.publication_date)}</td>
        <td className="c-score">
          {r.score == null ? "—" : <ScoreBar score={r.score} tier={r.tier} />}
          <div className="row" style={{ gap: 6, marginTop: 4 }}>
            {r.confidence != null && (
              <span
                className={`conf sm ${r.confidence >= 70 ? "conf-high" : r.confidence >= 45 ? "conf-mid" : "conf-low"}`}
                title="Confidence"
              >
                C {r.confidence}
              </span>
            )}
            {r.edge && r.tier !== "low" && (
              <span
                className="conf sm conf-low"
                title="Edge case: close to a cutoff, or model and rules disagree"
              >
                Edge case
              </span>
            )}
          </div>
        </td>
        <td className="c-tier">
          {historical && r.score != null ? (
            <span className="faint">Demo score</span>
          ) : r.tier ? (
            <TierChip tier={r.tier} override={r.override} />
          ) : (
            <span className="faint">Not scored</span>
          )}
        </td>
        <td className="c-reason">
          <button
            type="button"
            className="btn sm ruling-toggle"
            aria-label={`${expanded ? "Collapse" : "Expand"} details for ${r.case_id}`}
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            onClick={(event) => {
              event.stopPropagation();
              setExpanded((open) => !open);
            }}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </td>
        <td className="c-sum">
          <div className="ruling-status-icons">
            {historical ? (
              !toStudy && <span className="faint">{r.personal_status}</span>
            ) : (
              <SummaryStatus ruling={r} />
            )}
            {toStudy && (
              <span
                className="ruling-study-status"
                role="img"
                aria-label="To study"
                title="To study"
              >
                <Bookmark size={20} aria-hidden="true" />
              </span>
            )}
          </div>
        </td>
      </tr>
      {expanded && (
        <tr id={detailsId} className="ruling-details">
          <td colSpan={COLS.length}>
            {!historical && r.subject && <p className="font-semibold">{r.subject}</p>}
            {!historical && <VerifiedBadge n={r.verified_by} disputed={r.disputed} compact />}
            <p className="reason">{r.reason || "No relevance explanation available."}</p>
            {r.topics?.length > 0 && (
              <div className="row">
                {r.topics.map((topic) => (
                  <span key={topic} className="tag">
                    {topic}
                  </span>
                ))}
              </div>
            )}
          </td>
        </tr>
      )}
    </>
  );
});

function SearchFilter({ value, search }) {
  return (
    <Link
      className="btn sm active"
      to="/list"
      search={search}
      resetScroll={false}
      aria-label={`Clear search filter: ${value}`}
    >
      Search: {value} <span aria-hidden="true">×</span>
    </Link>
  );
}

export function HistoricalTriage({ caseId, query, sort, status }) {
  const nb = useNotebook();
  const navigate = useNavigate({ from: "/list" });
  const q = query.trim();
  const matches =
    q.length >= 2 ? new Set(findHistoricalJudgments(nb.cases, q).map((hit) => hit.id)) : null;
  const rows = nb.cases
    .filter(
      (judgment) =>
        (!caseId || judgment.id === caseId) &&
        (status === "All" ||
          (judgment.status !== "awaiting" && nb.status(judgment.id) === status)) &&
        (matches
          ? matches.has(judgment.id)
          : !q ||
            [
              judgment.title,
              judgment.id,
              judgment.sourceTitle ?? "",
              ...judgment.summaries.de,
              ...judgment.summaries.fr,
            ].some((text) => text.toLowerCase().includes(q.toLowerCase()))),
    )
    .sort((a, b) => {
      if (sort === "decision") return (b.decisionDate ?? "").localeCompare(a.decisionDate ?? "");
      if (sort === "publication")
        return (b.publicationDate ?? "").localeCompare(a.publicationDate ?? "");
      return (b.relevance?.score ?? -1) - (a.relevance?.score ?? -1);
    });

  const updateFilters = (filters) => {
    void navigate({
      to: "/list",
      search: { source: "local", q: query, sort, status, caseId: caseId || undefined, ...filters },
      resetScroll: false,
    });
  };

  return (
    <section className="stack" aria-label="Reference data set in Triage">
      <div className="row spread">
        <div>
          <h2>Reference data set</h2>
          <p className="muted" role="status">
            {rows.length} {rows.length === 1 ? "judgment" : "judgments"}
          </p>
        </div>
      </div>
      <div className="card">
        <div className="row">
          <input
            type="search"
            aria-label="Search reference data set"
            placeholder="Search reference data set"
            value={caseId || query}
            onChange={(event) => updateFilters({ caseId: undefined, q: event.target.value })}
          />
          {(caseId || q) && (
            <SearchFilter value={caseId || q} search={{ source: "local", sort, status }} />
          )}
          <label className="row">
            Review status
            <select
              value={status}
              onChange={(event) => updateFilters({ status: event.target.value })}
            >
              {["All", ...reviewStatuses].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <label className="row">
            Sort by
            <select value={sort} onChange={(event) => updateFilters({ sort: event.target.value })}>
              <option value="relevance">Relevance</option>
              <option value="decision">Decision date</option>
              <option value="publication">Publication date</option>
            </select>
          </label>
        </div>
        {sort === "publication" && (
          <p className="faint mt-3">
            {nb.cases.some((judgment) => judgment.publicationDate)
              ? "Judgments without a publication date appear last."
              : "Publication dates are unavailable. Showing relevance order."}
          </p>
        )}
        {rows.length ? (
          <table className="table">
            <thead>
              <tr>
                {COLS.map(([key, label]) => (
                  <th key={key}>{key === "summary_status" ? "Review status" : label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((judgment) => (
                <Row
                  key={judgment.id}
                  historical
                  toStudy={nb.status(judgment.id) === "To Study"}
                  onOpen={(id) => {
                    nb.select(id);
                    void navigate({ to: "/study", search: { dataset: "reference" } });
                  }}
                  r={{
                    case_id: judgment.id,
                    subject: judgment.title,
                    decision_date: judgment.decisionDate,
                    publication_date: judgment.publicationDate,
                    score: judgment.relevance?.score,
                    reason: judgment.relevance?.explanation,
                    personal_status:
                      judgment.status === "awaiting"
                        ? "Awaiting processing"
                        : nb.status(judgment.id),
                  }}
                />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">
            <p>{nb.ready ? "No matching judgments." : "Loading reference data set…"}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export default function Triage({ status, notify, onOpen, caseId, query }) {
  const { status: notebookStatus } = useNotebook();
  const [win, setWin] = useState(() => {
    if (query || caseId) return "all";
    try {
      const saved = localStorage.getItem("win");
      return Object.hasOwn(WINDOWS, saved) ? saved : "q2";
    } catch {
      return "q2";
    }
  });
  const [rows, setRows] = useState(() => (caseId || query ? null : cache[win] || null));
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const more = useRef(null);
  const [tier, setTier] = useState("all");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState(["score", -1]);
  const w = WINDOWS[win];

  const load = (signal) => {
    const params = new URLSearchParams();
    if (caseId) params.set("case_id", caseId);
    else {
      if (w.start) {
        params.set("start", w.start);
        params.set("end", w.end);
      }
      if (query) params.set("q", query);
    }
    api
      .get(`/api/rulings?${params}`, signal)
      .then((d) => {
        if (signal?.aborted) return;
        setError("");
        // precompute the search text once per load instead of on every keystroke
        d.forEach((r) => {
          r._q = [r.case_id, r.reason, r.legal_field, r.subject, ...(r.topics || [])]
            .join(" ")
            .toLowerCase();
        });
        if (!caseId && !query) cache[win] = d;
        setRows(d);
      })
      .catch((e) => {
        if (!signal?.aborted) setError(e.message);
      });
  };
  useEffect(() => {
    try {
      if (!caseId && !query) localStorage.setItem("win", win);
    } catch {}
    const request = new AbortController();
    setRows(caseId || query ? null : cache[win] || null);
    setError("");
    load(request.signal);
    return () => request.abort();
  }, [caseId, query, win]);
  const dq = useDeferredValue(q);
  const running = status && Object.values(status.jobs || {}).some((j) => j.running);
  const wasRunning = useRef(false);
  useEffect(() => {
    const request = new AbortController();
    const refresh = running || wasRunning.current;
    wasRunning.current = Boolean(running);
    if (refresh) load(request.signal);
    const timer = running ? setInterval(() => load(request.signal), 4000) : undefined;
    return () => {
      request.abort();
      clearInterval(timer);
    };
  }, [running, win, query]);

  const matchingRows = useMemo(() => {
    const start = caseId ? w.start : "";
    const end = caseId ? w.end : "";
    const terms = dq.toLowerCase().split(/\s+/).filter(Boolean);
    return (rows || []).filter((row) => {
      const date = row.decision_date || "";
      return (
        (!start || (date >= start && date <= end)) &&
        (!from || date >= from) &&
        (!to || (date && date <= to)) &&
        terms.every((term) => row._q.includes(term))
      );
    });
  }, [rows, caseId, w, from, to, dq]);

  const rowsByFilter = useMemo(() => {
    const groups = {
      all: matchingRows,
      high: [],
      moderate: [],
      low: [],
      edge: [],
      checked: [],
      new: [],
      study: [],
      audit: [],
    };
    let labelled = 0;
    for (const row of matchingRows) {
      if (row.tier) groups[row.tier]?.push(row);
      if (row.edge && row.tier !== "low") groups.edge.push(row);
      const tone = summaryTone(row);
      if (tone === "checked" || tone === "approved") groups.checked.push(row);
      if (row.is_new) groups.new.push(row);
      if (notebookStatus(row.case_id) === "To Study") groups.study.push(row);
      if (row.is_known_positive) labelled++;
      if (row.tier === "high" && !row.is_known_positive) groups.audit.push(row);
    }
    if (!labelled) groups.audit = []; // the label audit only makes sense in quarters Suva has labelled
    return groups;
  }, [matchingRows, notebookStatus]);

  const view = useMemo(() => {
    const [k, dir] = sort;
    return [...rowsByFilter[tier]].sort((a, b) => {
      let x = a[k],
        y = b[k];
      if (k === "tier") {
        x = TIER_ORDER[x];
        y = TIER_ORDER[y];
      }
      if (x == null) return 1;
      if (y == null) return -1;
      return (x > y ? 1 : x < y ? -1 : 0) * dir;
    });
  }, [rowsByFilter, tier, sort]);

  // render the list in pages of 60 and add more as the user scrolls
  useEffect(() => setLimit(PAGE), [win, tier, dq, sort, from, to]);
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (e) => {
        if (e[0]?.isIntersecting) setLimit((l) => l + PAGE);
      },
      { rootMargin: "600px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [view, limit]);

  const job = (name) =>
    api
      .post(`/api/jobs/${name}`, {
        start: w.start || "2026-04-01",
        end: w.end || "2026-06-30",
        top: 30,
      })
      .then(() => notify(`${name} started`))
      .catch((e) => notify(e.message));
  const copyHits = async (mod) => {
    try {
      const txt = await api.get(
        `/api/hits?start=${w.start || "2000-01-01"}&end=${w.end || "2100-01-01"}&include_moderate=${mod}`,
      );
      await navigator.clipboard.writeText(txt);
      notify(`Hit list copied (${txt ? txt.split(",").length : 0} rulings)`);
    } catch (error) {
      notify(error.message);
    }
  };

  return (
    <div className="stack">
      <div className="triage-metrics">
        {METRIC_GROUPS.map(([group, metrics]) => (
          <section key={group} className="triage-metric-group" aria-label={group}>
            <h3>{group}</h3>
            <div className="triage-metric-items">
              {metrics
                .filter(([key]) => key !== "audit" || rowsByFilter.audit.length > 0)
                .map(([key, label, title]) => (
                  <button
                    key={key}
                    type="button"
                    className={`stat ${tier === key ? "active" : ""}`}
                    data-metric={key}
                    title={title}
                    aria-pressed={tier === key}
                    onClick={() => setTier(key)}
                  >
                    <div className="n">{rowsByFilter[key].length}</div>
                    <div className="l">{label}</div>
                  </button>
                ))}
            </div>
          </section>
        ))}
      </div>

      <div className="card" style={{ marginTop: 22 }}>
        <div className="triage-toolbar">
          <div className="triage-toolbar-dates">
            <div className="tabs" role="group" aria-label="Decision period">
              {Object.entries(WINDOWS).map(([key, period]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={win === key}
                  className={`btn ${win === key ? "active" : ""}`}
                  onClick={() => setWin(key)}
                >
                  {period.label}
                </button>
              ))}
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`btn triage-toolbar-button ${from || to ? "active" : ""}`}
                >
                  <CalendarDays size={16} aria-hidden="true" />
                  Dates
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="grid gap-3 rounded-xl"
                aria-label="Decision dates"
              >
                <h3 className="text-sm font-semibold">Decision dates</h3>
                <label className="grid gap-1 text-sm">
                  From
                  <input
                    className="soft-control rounded-lg px-3 py-2"
                    type="date"
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  To
                  <input
                    className="soft-control rounded-lg px-3 py-2"
                    type="date"
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                  />
                </label>
              </PopoverContent>
            </Popover>
          </div>
          <div className="triage-toolbar-tools">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="btn triage-toolbar-button">
                  Actions <ChevronDown size={14} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 rounded-xl">
                <DropdownMenuLabel>Share results</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => void copyHits(false)}>
                  Copy highly relevant
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copyHits(true)}>
                  Copy high and moderate
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a
                    href={`/api/export?start=${w.start || "2000-01-01"}&end=${w.end || "2100-01-01"}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Export period
                  </a>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Dataset</DropdownMenuLabel>
                <DropdownMenuItem disabled={Boolean(running)} onSelect={() => void job("crawl")}>
                  Fetch rulings
                </DropdownMenuItem>
                <DropdownMenuItem disabled={Boolean(running)} onSelect={() => void job("triage")}>
                  Re-score
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={Boolean(running)}
                  onSelect={() => void job("summarise")}
                >
                  Summarise top 30
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <label className="soft-control triage-toolbar-search">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search Web dataset"
                placeholder="Search rulings"
                value={q}
                onChange={(event) => setQ(event.target.value)}
              />
            </label>
            <select
              aria-label="Sort Web dataset judgments"
              className="mobile-sort"
              value={sort.join(":")}
              onChange={(event) => {
                const [key, direction] = event.target.value.split(":");
                setSort([key, +direction]);
              }}
            >
              <option value="score:-1">Score ↓</option>
              <option value="decision_date:-1">Decided ↓</option>
              <option value="publication_date:-1">Published ↓</option>
              <option value="case_id:1">Ruling A–Z</option>
            </select>
          </div>
        </div>
        {(caseId || query || from || to) && (
          <div className="row triage-active-filters" aria-label="Active filters">
            {(caseId || query) && (
              <SearchFilter value={caseId || query} search={{ source: "team" }} />
            )}
            {(from || to) && (
              <button
                type="button"
                className="btn sm active"
                aria-label="Clear decision dates"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
              >
                {from && to
                  ? `${fmtDate(from)} – ${fmtDate(to)}`
                  : from
                    ? `From ${fmtDate(from)}`
                    : `To ${fmtDate(to)}`}{" "}
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
        )}
        {running && (
          <div className="inset log" style={{ marginTop: 14 }}>
            {Object.entries(status.jobs)
              .filter(([, j]) => j.running)
              .map(([k, j]) => `${k}…\n${j.log.join("\n")}`)
              .join("\n")}
          </div>
        )}
        {error ? (
          <div className="empty" role="alert">
            <p>{error}</p>
            <button className="btn mt-2" onClick={() => load()}>
              Retry
            </button>
          </div>
        ) : rows === null ? (
          <div className="empty">Loading…</div>
        ) : view.length === 0 ? (
          <div className="empty">
            {tier === "new"
              ? "No new judgments match these filters."
              : caseId || query || tier !== "all" || dq || from || to
                ? "No matching judgments with the current filters."
                : "No rulings in this period. Fetch rulings or add a ruling."}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {COLS.map(([k, l]) => (
                  <th
                    key={k}
                    className={sort[0] === k ? "sorted" : ""}
                    aria-sort={sort[0] === k ? (sort[1] > 0 ? "ascending" : "descending") : "none"}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setSort([k, sort[0] === k ? -sort[1] : k === "score" ? -1 : 1])
                      }
                    >
                      {l} {sort[0] === k ? (sort[1] > 0 ? "▲" : "▼") : ""}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.slice(0, limit).map((r) => (
                <Row
                  key={r.case_id}
                  r={r}
                  onOpen={onOpen}
                  toStudy={notebookStatus(r.case_id) === "To Study"}
                />
              ))}
            </tbody>
          </table>
        )}
        {rows && view.length > limit && (
          <div ref={more} className="row" style={{ justifyContent: "center", marginTop: 14 }}>
            <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>
              Show {Math.min(PAGE, view.length - limit)} more of {view.length - limit}
            </button>
          </div>
        )}
        {rows && view.length > 0 && (
          <div className="faint" style={{ textAlign: "center", marginTop: 10 }}>
            {Math.min(limit, view.length)} of {view.length} rulings{dq ? ` for “${dq}”` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
