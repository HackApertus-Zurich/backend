import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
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

const Row = memo(function Row({ r, onOpen, highlighted = false, historical = false }) {
  return (
    <tr className={highlighted ? "r search-target" : "r"} onClick={() => onOpen(r.case_id)}>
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
        <div className="reason">{r.reason}</div>
        <div>
          {(r.topics || []).slice(0, 4).map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
        </div>
      </td>
      <td className="c-sum">
        {historical ? (
          <span className="faint">{r.personal_status}</span>
        ) : (
          <>
            <VerifiedBadge n={r.verified_by} disputed={r.disputed} compact />{" "}
            {r.summary_status === "approved" ? (
              <span className="badge-ok">✓ approved</span>
            ) : r.summary_status ? (
              <span className={r.verified ? "badge-ok" : "badge-warn"}>
                {r.verified ? "Draft · checked" : "Draft · review"}
              </span>
            ) : (
              <span className="faint">on click</span>
            )}
          </>
        )}
      </td>
    </tr>
  );
});

export function HistoricalTriage({ caseId, query, sort, status }) {
  const nb = useNotebook();
  const navigate = useNavigate({ from: "/list" });
  const q = query.trim();
  const matches =
    q.length >= 2 ? new Set(findHistoricalJudgments(nb.cases, q).map((hit) => hit.id)) : null;
  const rows = nb.cases
    .filter((judgment) =>
      caseId
        ? judgment.id === caseId
        : (status === "All" ||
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
      search: { source: "local", q: query, sort, status, ...filters },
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
        {caseId && (
          <Link className="btn" to="/list" search={{ source: "local" }}>
            Show full reference data set
          </Link>
        )}
      </div>
      <div className="card">
        {!caseId && (
          <div className="row">
            <input
              type="search"
              aria-label="Search reference data set"
              placeholder="Search reference data set"
              value={query}
              onChange={(event) => updateFilters({ q: event.target.value })}
            />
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
              <select
                value={sort}
                onChange={(event) => updateFilters({ sort: event.target.value })}
              >
                <option value="relevance">Relevance</option>
                <option value="decision">Decision date</option>
                <option value="publication">Publication date</option>
              </select>
            </label>
          </div>
        )}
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
                  highlighted={Boolean(caseId)}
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
            {nb.ready && q && (
              <button type="button" className="btn mt-3" onClick={() => updateFilters({ q: "" })}>
                Clear search
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default function Triage({ status, notify, onOpen, caseId, query, runRevision }) {
  const [win, setWin] = useState(() => {
    if (query) return "all";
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
  }, [caseId, query, win, runRevision]);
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

  const counts = useMemo(() => {
    const c = { high: 0, moderate: 0, low: 0, edge: 0, verified: 0, new: 0, audit: 0, labelled: 0 };
    (rows || []).forEach((r) => {
      if (r.tier) c[r.tier] = (c[r.tier] || 0) + 1;
      if (r.edge && r.tier !== "low") c.edge++;
      if (r.verified_by > 0) c.verified++;
      if (r.is_new) c.new++;
      if (r.is_known_positive) c.labelled++;
      if (r.tier === "high" && !r.is_known_positive) c.audit++;
    });
    if (!c.labelled) c.audit = 0; // the label audit only makes sense in quarters Suva has labelled
    return c;
  }, [rows]);

  const view = useMemo(() => {
    let v = (rows || []).filter(
      (r) =>
        tier === "all" ||
        (tier === "edge"
          ? r.edge && r.tier !== "low"
          : tier === "verified"
            ? r.verified_by > 0
            : tier === "new"
              ? r.is_new
              : tier === "audit"
                ? r.tier === "high" && !r.is_known_positive
                : r.tier === tier),
    );
    if (from) v = v.filter((r) => (r.decision_date || "") >= from);
    if (to) v = v.filter((r) => (r.decision_date || "") <= to);
    if (dq) {
      const terms = dq.toLowerCase().split(/\s+/).filter(Boolean);
      v = v.filter((r) => terms.every((t) => r._q.includes(t)));
    }
    const [k, dir] = sort;
    return [...v].sort((a, b) => {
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
  }, [rows, tier, dq, sort, from, to]);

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

  if (caseId) {
    return (
      <section className="card stack" aria-label="Triage search result">
        <div className="row spread">
          <h2>Triage · {caseId}</h2>
          <Link className="btn" to="/list" search={{}}>
            Show all triage results
          </Link>
        </div>
        {error ? (
          <div role="alert" className="empty">
            <p>{error}</p>
            <button className="btn mt-2" onClick={() => load()}>
              Retry
            </button>
          </div>
        ) : rows === null ? (
          <p role="status">Loading judgment…</p>
        ) : !rows.length ? (
          <p>No matching judgment.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                {COLS.map(([key, label]) => (
                  <th key={key}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Row key={row.case_id} r={row} onOpen={onOpen} highlighted />
              ))}
            </tbody>
          </table>
        )}
      </section>
    );
  }

  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>Federal Supreme Court rulings – {w.label}</h2>
          {query ? (
            <div className="row">
              <p className="muted" role="status">
                {rows
                  ? `${rows.length.toLocaleString("en-GB")} team matches for “${query}”`
                  : `Full-text search: “${query}”`}
              </p>
              <Link className="btn sm" to="/list" search={{}}>
                Clear search
              </Link>
            </div>
          ) : (
            <div className="muted">
              Decided in the selected quarter, sorted by relevance for Suva. Every tier comes with a
              reason and quotes from the ruling.
            </div>
          )}
        </div>
        <div className="tabs">
          {Object.entries(WINDOWS).map(([k, v]) => (
            <button
              key={k}
              className={`btn ${win === k ? "active" : ""}`}
              onClick={() => setWin(k)}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid triage-metrics" style={{ marginTop: 18 }}>
        {[
          ["all", query ? "All matches" : "All rulings", rows?.length || 0],
          ["high", "Highly relevant", counts.high],
          ["moderate", "Moderate", counts.moderate],
          ["low", "Low", counts.low],
          ["edge", "Edge cases to check", counts.edge],
          ["verified", "Checked by a lawyer", counts.verified],
          ["new", "New", counts.new],
          ...(counts.audit
            ? [["audit", "Label audit: high, not on Suva's list", counts.audit]]
            : []),
        ].map(([k, l, n]) => (
          <button
            key={k}
            type="button"
            className={`stat ${tier === k ? "active" : ""}`}
            aria-pressed={tier === k}
            onClick={() => setTier(k)}
          >
            <div className={`n ${k !== "all" ? "tier-" + k : ""}`}>{n}</div>
            <div className="l">{l}</div>
          </button>
        ))}
      </div>

      <div className="card" style={{ marginTop: 22 }}>
        <div className="row spread">
          <div className="row search-row">
            <input
              type="search"
              aria-label="Search Web dataset"
              className="search"
              placeholder={query ? "Filter matching rows…" : "Search: ruling, topic, keyword…"}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <label className="datef" title="Decision date from">
              from <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="datef" title="Decision date to">
              to <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </label>
            {(from || to) && (
              <button
                className="btn sm"
                aria-label="Clear dates"
                onClick={() => {
                  setFrom("");
                  setTo("");
                }}
              >
                ×
              </button>
            )}
            <select
              aria-label="Sort Web dataset judgments"
              className="mobile-sort"
              value={sort.join(":")}
              onChange={(e) => {
                const [k, d] = e.target.value.split(":");
                setSort([k, +d]);
              }}
            >
              <option value="score:-1">Score ↓</option>
              <option value="decision_date:-1">Decided ↓</option>
              <option value="publication_date:-1">Published ↓</option>
              <option value="case_id:1">Ruling A–Z</option>
            </select>
          </div>
          <div className="row actions">
            <button className="btn" onClick={() => copyHits(false)}>
              Copy hit list
            </button>
            <button className="btn" onClick={() => copyHits(true)}>
              + moderate
            </button>
            <a
              className="btn"
              href={`/api/export?start=${w.start || "2000-01-01"}&end=${w.end || "2100-01-01"}`}
              target="_blank"
              rel="noreferrer"
            >
              Export
            </a>
            <button className="btn admin" disabled={running} onClick={() => job("crawl")}>
              Fetch rulings
            </button>
            <button className="btn admin" disabled={running} onClick={() => job("triage")}>
              Re-score
            </button>
            <button className="btn primary" disabled={running} onClick={() => job("summarise")}>
              Summarise top 30
            </button>
          </div>
        </div>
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
              : query || tier !== "all" || dq || from || to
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
                <Row key={r.case_id} r={r} onOpen={onOpen} />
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
