import { Ui, useUiLanguage } from "@/lib/ui-language";
import { useQuery } from "@tanstack/react-query";
import React, { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { JudgmentUsers } from "@/components/JudgmentUsers";
import { findHistoricalJudgments } from "@/lib/judgment-search";
import { foundKeywords } from "@/lib/relevance-explain";
import { useNotebook } from "@/lib/use-notebook";
import { api, WINDOWS, fmtDate } from "../api.js";
import { VerifiedBadge } from "../explain.jsx";
import { Skeleton, SkeletonTable } from "@/components/ui/skeleton";

const COLS = [
  ["case_id", "No."],
  ["subject", "Title"],
  ["decision_date", "Decided"],
  ["publication_date", "Published"],
  ["score", "Score"],
  ["tier", "Relevance"],
  ["reason", "Why this rating"],
  ["users", "Users"],
  ["summary_status", "Summary"],
];
const TIER_LABELS = { high: "High", moderate: "Moderate", low: "Low" };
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
  if (ruling.personal_status === "Agreed") return "checked";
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
    checked:
      ruling.personal_status === "Agreed"
        ? "Agreed in personal review"
        : "Draft passed automatic checks",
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

// scoring_signals keys -> labels in the translation table (lib/ui-messages)
const SIGNAL_LABELS = { model: "Model", rules: "Rules", similarity: "Similarity" };

function RatingSignals({ ruling }) {
  const signals = Object.entries(ruling.scoring_signals ?? {}).filter(([, value]) =>
    Number.isFinite(value),
  );
  return (
    <span className="ruling-signals">
      {signals.length ? (
        signals.map(([label, value]) => (
          <span key={label} className="ruling-signal">
            <Ui>{SIGNAL_LABELS[label] ?? label}</Ui> <strong>{Math.round(value)}</strong>
          </span>
        ))
      ) : (
        <Ui>{ruling.reason ? "Explanation" : "Details"}</Ui>
      )}
    </span>
  );
}

const Row = memo(function Row({ r, onOpen, historical = false, toStudy = false }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const title = r.subject || r.legal_field || "—";
  const studyUrl = `/study?dataset=${historical ? "reference" : "web"}&caseId=${encodeURIComponent(r.case_id)}`;

  function openStudy(event) {
    event.stopPropagation();
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(r.case_id);
  }

  function activate() {
    if (expanded) onOpen(r.case_id);
    else setExpanded(true);
  }

  return (
    <>
      <tr
        className="r"
        onClick={() => {
          if (matchMedia("(max-width: 767px)").matches) setExpanded((open) => !open);
          else activate();
        }}
      >
        <td className="c-case">
          <div className="case">
            <a
              href={studyUrl}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                  event.stopPropagation();
                  return;
                }
                event.preventDefault();
                event.stopPropagation();
                if (matchMedia("(max-width: 767px)").matches) onOpen(r.case_id);
                else activate();
              }}
            >
              {r.case_id}
            </a>
            {r.is_new && (
              <span className="new-ruling" title="Arrived with a recent daily update">
                <Ui>{"New"}</Ui>
              </span>
            )}
          </div>
        </td>
        <td className="c-title">
          <TooltipProvider delayDuration={250}>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="ruling-title triage-desktop-title"
                  aria-expanded={expanded}
                  aria-controls={expanded ? detailsId : undefined}
                  onClick={(event) => {
                    event.stopPropagation();
                    setExpanded((open) => !open);
                  }}
                >
                  {title}
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" className="triage-title-tooltip">
                {title}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <a className="ruling-title triage-mobile-title" href={studyUrl} onClick={openStudy}>
            {title}
          </a>
          {r.suva_party && (
            <span className="tag">
              <Ui>{"Suva is party"}</Ui>
            </span>
          )}
        </td>
        <td className="c-dec">{fmtDate(r.decision_date)}</td>
        <td className="c-pub">{fmtDate(r.publication_date)}</td>
        <td className="c-score">
          <span className="ruling-score">{r.score == null ? "—" : Math.round(r.score)}</span>
        </td>
        <td className="c-tier">
          {r.score != null && (
            <span className="triage-mobile-score" aria-label="Score">
              {Math.round(r.score)}
            </span>
          )}
          {r.tier ? (
            <span
              className={`ruling-tier tier-${r.tier}`}
              title={r.override ? "Relevance manually changed" : undefined}
            >
              {<Ui>{TIER_LABELS[r.tier]}</Ui>}
            </span>
          ) : (
            <span className="faint">
              <Ui>{"Not scored"}</Ui>
            </span>
          )}
        </td>
        <td className="c-reason">
          <button
            type="button"
            className="ruling-rating-details"
            aria-label={`${expanded ? "Collapse" : "Expand"} rating details for ${r.case_id}`}
            aria-expanded={expanded}
            aria-controls={expanded ? detailsId : undefined}
            onClick={(event) => {
              event.stopPropagation();
              setExpanded((open) => !open);
            }}
          >
            <RatingSignals ruling={r} />
            <span className="triage-mobile-detail-label">
              <Ui>Details</Ui>
            </span>
            <ChevronDown size={15} aria-hidden="true" />
          </button>
        </td>
        <td className="c-users">
          <JudgmentUsers users={r.users} compact />
        </td>
        <td className="c-sum">
          <div className="ruling-status-icons">
            {r.personal_status === "Awaiting processing" ? (
              <span className="faint">{r.personal_status}</span>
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
        <tr
          id={detailsId}
          className="ruling-details"
          onClick={() => {
            if (!matchMedia("(max-width: 767px)").matches) onOpen(r.case_id);
          }}
        >
          <td colSpan={COLS.length}>
            <div className="ruling-detail-layout">
              <div className="ruling-detail-section">
                <p className="triage-expanded-title">{title}</p>
                <h4>
                  <Ui>{"Relevance explanation"}</Ui>
                </h4>
                <div className="triage-mobile-detail-data">
                  <dl>
                    <div>
                      <dt>
                        <Ui>Decided</Ui>
                      </dt>
                      <dd>{fmtDate(r.decision_date)}</dd>
                    </div>
                    <div>
                      <dt>
                        <Ui>Published</Ui>
                      </dt>
                      <dd>{fmtDate(r.publication_date)}</dd>
                    </div>
                  </dl>
                  <RatingSignals ruling={r} />
                </div>
                <p className="reason">{r.reason || <Ui>No relevance explanation available.</Ui>}</p>
                {r.topics?.length > 0 && (
                  <div className="ruling-detail-topics">
                    <h4>
                      <Ui>{"Topics"}</Ui>
                    </h4>
                    <ul className="row">
                      {r.topics.map((topic) => (
                        <li key={topic} className="tag">
                          {topic}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {foundKeywords(r.top_keywords).length > 0 && (
                  <div className="ruling-detail-topics">
                    <h4>
                      <Ui>{"Keywords found"}</Ui> (<Ui>{"Rules"}</Ui>)
                    </h4>
                    <ul className="row">
                      {foundKeywords(r.top_keywords).map((keyword) => (
                        <li key={keyword} className="tag" lang="de">
                          {keyword}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
              {!historical && (
                <div className="ruling-detail-section ruling-detail-assessment">
                  <h4>
                    <Ui>{"Assessment details"}</Ui>
                  </h4>
                  <dl>
                    {r.legal_field && (
                      <div>
                        <dt>
                          <Ui>{"Legal area"}</Ui>
                        </dt>
                        <dd>{r.legal_field}</dd>
                      </div>
                    )}
                    {r.confidence != null && (
                      <div>
                        <dt>
                          <Ui>{"Score confidence"}</Ui>
                        </dt>
                        <dd className="ruling-score">{r.confidence}%</dd>
                      </div>
                    )}
                    <div>
                      <dt>
                        <Ui>{"Human review"}</Ui>
                      </dt>
                      <dd>
                        <VerifiedBadge n={r.verified_by} disputed={r.disputed} />
                      </dd>
                    </div>
                  </dl>
                  {r.edge && r.tier !== "low" && (
                    <p className="ruling-edge-note">
                      <strong>
                        <Ui>{"Edge case."}</Ui>
                      </strong>{" "}
                      The score is close to a cutoff or the model and rules disagree.
                    </p>
                  )}
                </div>
              )}
              <a className="btn triage-mobile-open" href={studyUrl} onClick={openStudy}>
                <Ui>Open in Summary</Ui>
              </a>
            </div>
          </td>
        </tr>
      )}
    </>
  );
});

function DecisionPeriod({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef();
  const openedOnHover = useRef(false);
  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  function openOnHover(event) {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    if (open) return;
    openedOnHover.current = true;
    setOpen(true);
  }

  function closeAfterHover(event) {
    if (event.pointerType !== "mouse" || !openedOnHover.current) return;
    closeTimer.current = window.setTimeout(() => setOpen(false), 180);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        window.clearTimeout(closeTimer.current);
        if (next) openedOnHover.current = false;
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="btn triage-toolbar-button"
          aria-label={`Decision period: ${WINDOWS[value].label}`}
          onPointerEnter={openOnHover}
          onPointerLeave={closeAfterHover}
        >
          {WINDOWS[value].label}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="grid w-44 gap-1 rounded-xl p-1.5"
        aria-label="Decision period"
        onPointerEnter={openOnHover}
        onPointerLeave={closeAfterHover}
        onOpenAutoFocus={(event) => {
          if (openedOnHover.current) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          if (openedOnHover.current) event.preventDefault();
        }}
      >
        {Object.entries(WINDOWS).map(([key, period]) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            className="flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary focus-visible:bg-secondary aria-pressed:bg-secondary"
            onClick={() => {
              onChange(key);
              setOpen(false);
            }}
          >
            {period.label}
            {value === key && <Check size={14} aria-hidden="true" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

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

function referenceRows(notebook, caseId, query, reviewStatus, rankings, users) {
  const matches =
    query.length >= 2
      ? new Set(findHistoricalJudgments(notebook.cases, query).map((hit) => hit.id))
      : null;

  return notebook.cases.flatMap((judgment) => {
    const personalStatus =
      judgment.status === "awaiting" ? "Awaiting processing" : notebook.status(judgment.id);
    const ranking = rankings.get(judgment.id);
    const searchText = [
      judgment.id,
      judgment.title,
      judgment.sourceTitle,
      ...judgment.summaries.de,
      ...judgment.summaries.fr,
      ranking?.reason,
      ...foundKeywords(ranking?.top_keywords),
    ]
      .join(" ")
      .toLowerCase();
    if (
      caseId
        ? judgment.id !== caseId
        : matches
          ? !matches.has(judgment.id)
          : !searchText.includes(query.toLowerCase())
    )
      return [];
    if (!caseId && reviewStatus !== "All" && personalStatus !== reviewStatus) return [];
    return [
      {
        case_id: judgment.id,
        subject: judgment.title,
        decision_date: judgment.decisionDate,
        publication_date: judgment.publicationDate,
        score: ranking?.score,
        tier: ranking?.tier,
        reason: ranking?.reason,
        override: ranking?.override,
        topics: ranking?.topics,
        top_keywords: ranking?.top_keywords,
        scoring_signals: ranking?.scoring_signals,
        users: users ? (users[judgment.id] ?? ranking?.users ?? []) : ranking?.users,
        personal_status: personalStatus,
        _q: searchText,
      },
    ];
  });
}

export default function Triage({
  status,
  notify,
  onOpen,
  caseId,
  query,
  historical = false,
  historicalSort,
  historicalStatus = "All",
  attention = false,
}) {
  const { t } = useUiLanguage();
  const notebook = useNotebook();
  const navigate = useNavigate();
  const notebookStatus = notebook.status;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const [win, setWin] = useState(() => {
    if (historical || query || caseId || attention) return "all";
    try {
      const saved = localStorage.getItem("win");
      return Object.hasOwn(WINDOWS, saved) ? saved : "q2";
    } catch {
      return "q2";
    }
  });
  const [remoteRows, setRows] = useState(() => (caseId || query ? null : cache[win] || null));
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const more = useRef(null);
  const [tier, setTier] = useState("all");
  const [filterInput, setFilterInput] = useState("");
  const [textFilters, setTextFilters] = useState([]);
  const [topicFilters, setTopicFilters] = useState([]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState([
    historicalSort === "decision"
      ? "decision_date"
      : historicalSort === "publication"
        ? "publication_date"
        : "score",
    -1,
  ]);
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
          r._q = [
            r.case_id,
            r.reason,
            r.legal_field,
            r.subject,
            ...(r.topics || []),
            ...foundKeywords(r.top_keywords),
          ]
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
    if (historical) return;
    try {
      if (!caseId && !query) localStorage.setItem("win", win);
    } catch {}
    const request = new AbortController();
    setRows(caseId || query ? null : cache[win] || null);
    setError("");
    load(request.signal);
    return () => request.abort();
  }, [caseId, query, win, historical]);
  const running = !historical && status && Object.values(status.jobs || {}).some((j) => j.running);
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

  const { data: rankings } = useQuery({
    queryKey: ["ranked-rulings"],
    queryFn: ({ signal }) => api.get("/api/rulings", signal),
    enabled: historical,
  });
  const { data: referenceUsers } = useQuery({
    queryKey: ["reference-judgment-users"],
    queryFn: ({ signal }) => api.get("/api/reference/judgment-users", signal),
    enabled: historical,
  });
  const attentionActivity = useQuery({
    queryKey: ["dashboard-activity"],
    queryFn: ({ signal }) => api.get("/api/dashboard/activity", signal),
    enabled: attention,
  });
  const rows = historical
    ? notebook.ready
      ? referenceRows(
          notebook,
          caseId,
          query.trim(),
          historicalStatus,
          new Map((rankings ?? []).map((row) => [row.case_id, row])),
          referenceUsers,
        )
      : null
    : attention && !attentionActivity.data
      ? null
      : remoteRows;
  const displayError =
    error ||
    (attention && attentionActivity.isError ? "Could not load the human review queue." : "");
  const openRuling = historical
    ? (id) => {
        notebook.select(id);
        void navigate({ to: "/study", search: { dataset: "reference" } });
      }
    : onOpen;

  const matchingRows = useMemo(() => {
    const start = historical || caseId ? w.start : "";
    const end = w.end;
    const terms = textFilters.flatMap((filter) => filter.toLowerCase().split(/\s+/));
    const attentionIds = attention ? new Set(attentionActivity.data?.attention_ids) : null;
    return (rows || []).filter((row) => {
      const date = row.decision_date || "";
      return (
        (!attentionIds || attentionIds.has(row.case_id)) &&
        (!start || (date >= start && date <= end)) &&
        (!from || date >= from) &&
        (!to || (date && date <= to)) &&
        terms.every((term) => row._q.includes(term))
      );
    });
  }, [rows, historical, caseId, w, from, to, textFilters, attention, attentionActivity.data]);

  const topics = useMemo(
    () =>
      [...new Set(matchingRows.flatMap((row) => row.topics || []))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [matchingRows],
  );

  function setTopic(topic, selected) {
    setTopicFilters((filters) =>
      selected ? [...filters, topic] : filters.filter((filter) => filter !== topic),
    );
  }

  const rowsByFilter = useMemo(() => {
    const groups = {
      all: [],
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
    const selectedTopics = new Set(topicFilters);
    for (const row of matchingRows) {
      if (selectedTopics.size && !row.topics?.some((topic) => selectedTopics.has(topic))) continue;
      groups.all.push(row);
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
  }, [matchingRows, notebookStatus, topicFilters]);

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
  useEffect(() => setLimit(PAGE), [win, tier, textFilters, topicFilters, sort, from, to]);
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
      const txt = historical
        ? matchingRows
            .filter((row) => row.tier === "high" || (mod && row.tier === "moderate"))
            .map((row) => row.case_id)
            .join(",")
        : await api.get(
            `/api/hits?start=${w.start || "2000-01-01"}&end=${w.end || "2100-01-01"}&include_moderate=${mod}`,
          );
      await navigator.clipboard.writeText(txt);
      notify(`Hit list copied (${txt ? txt.split(",").length : 0} rulings)`);
    } catch (error) {
      notify(error.message);
    }
  };

  const activeCount =
    Number(tier !== "all") +
    Number(Boolean(caseId || query)) +
    textFilters.length +
    topicFilters.length +
    Number(Boolean(from || to)) +
    Number(attention) +
    Number(historical && historicalStatus !== "All");

  return (
    <div className="stack triage-page">
      <div className="triage-mobile-heading">
        <div>
          <h1>{t("Triage")}</h1>
          <p className="faint">
            {rows === null
              ? t("Loading judgments…")
              : `${view.length} ${t("judgments")} · ${WINDOWS[win].label}`}
          </p>
        </div>
        <button
          type="button"
          className="btn triage-mobile-filters"
          aria-expanded={filtersOpen}
          aria-controls={filtersId}
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} aria-hidden="true" />
          <Ui>Filters</Ui>
          {activeCount > 0 && <span className="triage-filter-count">{activeCount}</span>}
        </button>
      </div>
      <div id={filtersId} className="triage-filter-panel" data-open={filtersOpen}>
        <div className="triage-metrics">
          {METRIC_GROUPS.map(([group, metrics]) => (
            <section key={group} className="triage-metric-group" aria-label={group}>
              <h3>{t(group)}</h3>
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
                      <div className="n">
                        {rows === null && !displayError ? (
                          <Skeleton className="h-7 w-9" />
                        ) : (
                          rowsByFilter[key].length
                        )}
                      </div>
                      <div className="l">{t(label)}</div>
                    </button>
                  ))}
              </div>
            </section>
          ))}
        </div>

        <div className="triage-toolbar">
          <div className="triage-toolbar-dates">
            <DecisionPeriod value={win} onChange={setWin} />
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  className={`btn triage-toolbar-button ${from || to ? "active" : ""}`}
                >
                  <CalendarDays size={16} aria-hidden="true" />
                  <Ui>{"Dates"}</Ui>
                </button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="grid gap-3 rounded-xl"
                aria-label="Decision dates"
              >
                <h3 className="text-sm font-semibold">
                  <Ui>{"Decision dates"}</Ui>
                </h3>
                <label className="grid gap-1 text-sm">
                  <Ui>{"From"}</Ui>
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
          <div className="triage-toolbar-center">
            <form
              className="soft-control triage-toolbar-search"
              onSubmit={(event) => {
                event.preventDefault();
                const value = filterInput.trim().replace(/\s+/g, " ");
                if (!value) return;
                setTextFilters((filters) =>
                  filters.some((filter) => filter.toLowerCase() === value.toLowerCase())
                    ? filters
                    : [...filters, value],
                );
                setFilterInput("");
              }}
            >
              <button type="submit" aria-label="Add ruling filter">
                <Search size={16} aria-hidden="true" />
              </button>
              <input
                type="search"
                aria-label="Ruling filter"
                placeholder="Add ruling"
                value={filterInput}
                maxLength={160}
                onChange={(event) => setFilterInput(event.target.value)}
              />
            </form>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`btn triage-toolbar-button ${topicFilters.length ? "active" : ""}`}
                >
                  <Ui>{"Filter topics"}</Ui> <ChevronDown size={14} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-72 w-72 overflow-y-auto rounded-xl"
              >
                {topics.length ? (
                  topics.map((topic) => (
                    <DropdownMenuCheckboxItem
                      key={topic}
                      checked={topicFilters.includes(topic)}
                      onCheckedChange={(selected) => setTopic(topic, selected)}
                      onSelect={(event) => event.preventDefault()}
                    >
                      {topic}
                    </DropdownMenuCheckboxItem>
                  ))
                ) : (
                  <DropdownMenuLabel>
                    <Ui>{"No topics available"}</Ui>
                  </DropdownMenuLabel>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="triage-toolbar-tools">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="btn triage-toolbar-button">
                  <Ui>{"Actions"}</Ui> <ChevronDown size={14} aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 rounded-xl">
                <DropdownMenuLabel>
                  <Ui>{"Share results"}</Ui>
                </DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => void copyHits(false)}>
                  Copy highly relevant
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void copyHits(true)}>
                  Copy high and moderate
                </DropdownMenuItem>
                {historical ? (
                  <DropdownMenuItem asChild>
                    <a
                      download="reference-rulings.csv"
                      href={`data:text/csv;charset=utf-8,${encodeURIComponent(
                        [
                          ["No.", "Title", "Decided", "Published", "Score", "Relevance"],
                          ...matchingRows.map((row) => [
                            row.case_id,
                            row.subject,
                            row.decision_date,
                            row.publication_date,
                            row.score,
                            row.tier,
                          ]),
                        ]
                          .map((row) =>
                            row
                              .map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`)
                              .join(","),
                          )
                          .join("\r\n"),
                      )}`}
                    >
                      <Ui>{"Export period"}</Ui>
                    </a>
                  </DropdownMenuItem>
                ) : (
                  <>
                    <DropdownMenuItem asChild>
                      <a
                        href={`/api/export?start=${w.start || "2000-01-01"}&end=${w.end || "2100-01-01"}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Ui>{"Export period"}</Ui>
                      </a>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>
                      <Ui>{"Dataset"}</Ui>
                    </DropdownMenuLabel>
                    <DropdownMenuItem
                      disabled={Boolean(running)}
                      onSelect={() => void job("crawl")}
                    >
                      <Ui>{"Fetch rulings"}</Ui>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={Boolean(running)}
                      onSelect={() => void job("triage")}
                    >
                      <Ui>{"Re-score"}</Ui>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={Boolean(running)}
                      onSelect={() => void job("summarise")}
                    >
                      <Ui>{"Summarise top 30"}</Ui>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <select
              aria-label="Sort judgments"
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
              <option value="subject:1">Title A–Z</option>
            </select>
          </div>
        </div>
      </div>
      <div className="card triage-results-card">
        {(caseId ||
          attention ||
          query ||
          textFilters.length > 0 ||
          topicFilters.length > 0 ||
          from ||
          to ||
          (historical && historicalStatus !== "All")) && (
          <div className="row triage-active-filters" aria-label="Active filters">
            {(caseId || query) && (
              <SearchFilter
                value={caseId || query}
                search={
                  historical
                    ? { source: "local", sort: historicalSort, status: historicalStatus }
                    : { source: "team" }
                }
              />
            )}
            {attention && (
              <Link
                className="btn sm active"
                to="/list"
                search={{ source: "team", caseId: caseId || undefined, q: query || undefined }}
                aria-label="Clear human attention filter"
              >
                <Ui>{"Needs human attention"}</Ui> <span aria-hidden="true">×</span>
              </Link>
            )}
            {historical && historicalStatus !== "All" && (
              <Link
                className="btn sm active"
                to="/list"
                aria-label={`Clear review status: ${historicalStatus}`}
                search={{
                  source: "local",
                  caseId: caseId || undefined,
                  q: query || undefined,
                  sort: historicalSort,
                }}
              >
                {historicalStatus} <span aria-hidden="true">×</span>
              </Link>
            )}
            {textFilters.map((filter) => (
              <button
                key={filter}
                type="button"
                className="btn sm active"
                aria-label={`Remove ruling filter: ${filter}`}
                onClick={() =>
                  setTextFilters((filters) => filters.filter((value) => value !== filter))
                }
              >
                {filter} <span aria-hidden="true">×</span>
              </button>
            ))}
            {topicFilters.map((topic) => (
              <button
                key={topic}
                type="button"
                className="btn sm active"
                aria-label={`Remove topic filter: ${topic}`}
                onClick={() => setTopic(topic, false)}
              >
                {topic} <span aria-hidden="true">×</span>
              </button>
            ))}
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
        {displayError ? (
          <div className="empty" role="alert">
            <p>{displayError}</p>
            <button
              className="btn mt-2"
              onClick={() => {
                if (attention && attentionActivity.isError) void attentionActivity.refetch();
                if (error) load();
              }}
            >
              <Ui>{"Retry"}</Ui>
            </button>
          </div>
        ) : rows === null ? (
          <SkeletonTable />
        ) : view.length === 0 ? (
          <div className="empty">
            {t(
              tier === "new"
                ? "No new judgments match these filters."
                : caseId ||
                    query ||
                    tier !== "all" ||
                    textFilters.length > 0 ||
                    topicFilters.length > 0 ||
                    from ||
                    to
                  ? "No matching judgments with the current filters."
                  : "No rulings in this period. Fetch rulings or add a ruling.",
            )}
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {COLS.map(([k, l]) => (
                  <th
                    key={k}
                    data-column={k}
                    className={sort[0] === k ? "sorted" : ""}
                    aria-sort={sort[0] === k ? (sort[1] > 0 ? "ascending" : "descending") : "none"}
                  >
                    {k === "users" || k === "reason" ? (
                      t(l)
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setSort([k, sort[0] === k ? -sort[1] : k === "score" ? -1 : 1])
                        }
                      >
                        {t(l)} {sort[0] === k ? (sort[1] > 0 ? "▲" : "▼") : ""}
                      </button>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.slice(0, limit).map((r) => (
                <Row
                  key={r.case_id}
                  r={r}
                  onOpen={openRuling}
                  historical={historical}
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
            {Math.min(limit, view.length)} of {view.length} rulings
          </div>
        )}
      </div>
    </div>
  );
}
