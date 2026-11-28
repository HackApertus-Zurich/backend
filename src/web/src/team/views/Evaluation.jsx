import { Ui } from "@/lib/ui-language";
import React, { useEffect, useState } from "react";
import { api, fmtDate, WINDOWS } from "../api.js";

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const JUDGE = [
  ["facts", "Facts"],
  ["holding", "Holding"],
  ["citations", "Citations (E./BGE)"],
  ["style", "Suva style"],
  ["terminology", "Legal terminology"],
];

function Metrics({ title, m, note, n }) {
  if (!m) return null;
  return (
    <div className="card">
      <h3>{title}</h3>
      {note && <div className="faint">{note}</div>}
      <div className="grid g4" style={{ marginTop: 12 }}>
        <div className="metric">
          <div className="v">{pct(m.recall)}</div>
          <div className="k">
            <Ui>{"Recall"}</Ui>
          </div>
        </div>
        <div className="metric">
          <div className="v">{pct(m.precision)}</div>
          <div className="k">
            <Ui>{"Precision"}</Ui>
          </div>
        </div>
        <div className="metric">
          <div className="v">{m.f2?.toFixed(2)}</div>
          <div className="k">F2</div>
        </div>
        <div className="metric">
          <div className="v">
            {m.tp}/{m.gold}
          </div>
          <div className="k">found · {m.predicted} flagged</div>
        </div>
      </div>
      {n != null &&
        (() => {
          const tp = m.tp,
            fp = m.predicted - m.tp,
            fn = m.gold - m.tp,
            tn = n - tp - fp - fn;
          return (
            <table className="mini confusion" style={{ marginTop: 12 }}>
              <thead>
                <tr>
                  <th>{n.toLocaleString("en-US")} rulings</th>
                  <th className="num">On Suva's list</th>
                  <th className="num">Not on Suva's list</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Flagged by us</td>
                  <td className="num">
                    <b>TP {tp}</b>
                  </td>
                  <td className="num">FP {fp.toLocaleString("en-US")}</td>
                </tr>
                <tr>
                  <td>Not flagged</td>
                  <td className="num">
                    <b className={fn ? "neg" : ""}>FN {fn}</b>
                  </td>
                  <td className="num">TN {tn.toLocaleString("en-US")}</td>
                </tr>
              </tbody>
            </table>
          );
        })()}
    </div>
  );
}

function Kpi({ v, k, tone }) {
  return (
    <div className="metric">
      <div className={`v ${tone || ""}`}>{v ?? "–"}</div>
      <div className="k">{k}</div>
    </div>
  );
}

export default function Evaluation({ status, notify }) {
  const b = status?.backtest;
  const [k, setK] = useState(null);
  const [busy, setBusy] = useState(false);
  const running = Boolean(status?.jobs?.backtest?.running);
  useEffect(() => {
    const request = new AbortController();
    api
      .get(`/api/kpi?start=${WINDOWS.q2.start}&end=${WINDOWS.q2.end}`, request.signal)
      .then(setK)
      .catch((e) => {
        if (!request.signal.aborted) notify(e.message);
      });
    return () => request.abort();
  }, [running]);
  const run = async () => {
    setBusy(true);
    try {
      await api.post("/api/jobs/backtest", { start: "2025-10-01", end: "2026-03-31" });
      notify("Backtest started");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };
  const se = k?.summary_eval;
  const cov = k?.coverage;
  const rel = k ? (k.tiers.high || 0) + (k.tiers.moderate || 0) : 0;
  return (
    <div className="stack">
      <div className="row spread">
        <div>
          <h2>
            <Ui>{"KPIs and methodology"}</Ui>
          </h2>
          <div className="muted">
            What the system did this quarter, how well it matches Suva's own picks, and how it
            improved across versions.
          </div>
        </div>
        <button className="btn" disabled={busy || running} onClick={run}>
          {running ? "Backtest running…" : "Re-run backtest"}
        </button>
      </div>

      {k && (
        <div className="card">
          <h3>
            <Ui>{"Q2 2026 at a glance"}</Ui>
          </h3>
          {cov?.sources?.triage_export > 0 && (
            <p className="faint">
              Includes {cov.sources.triage_export.toLocaleString("en-US")} judgments from the
              archived triage export without local full text.
            </p>
          )}
          <div className="grid g6" style={{ marginTop: 12 }}>
            <Kpi v={k.rulings.toLocaleString("en-US")} k="rulings in period" />
            <Kpi v={k.tiers.high || 0} k="highly relevant" tone="tier-high" />
            <Kpi v={k.tiers.moderate || 0} k="moderate" tone="tier-moderate" />
            <Kpi v={k.summaries} k="DE + FR summaries" />
            <Kpi v={`${k.confidence.avg_relevant ?? "–"}`} k="avg. confidence (relevant)" />
            <Kpi v={k.confidence.edge_cases_relevant} k={`edge cases of ${rel}`} />
          </div>
          <div className="grid g6" style={{ marginTop: 12 }}>
            <Kpi v={`${k.summaries_verified_checks}/${k.summaries}`} k="citations auto-verified" />
            <Kpi v={k.approved} k="approved" />
            <Kpi v={k.lawyer_verified} k="checked by a lawyer" />
            <Kpi v={k.double_checked} k="double-checked (4 eyes)" />
            <Kpi v={k.disputed} k="disputed" />
            <Kpi v={k.log_entries} k="history entries" />
          </div>
        </div>
      )}

      {!b ? (
        <div className="card empty">
          <Ui>{"No backtest has run yet."}</Ui>
        </div>
      ) : (
        <>
          <div className="card">
            <h3>
              <Ui>{"Where does the evaluation come from?"}</Ui>
            </h3>
            <p>
              We run the same pipeline on all {b.rulings_in_window.toLocaleString("en-US")} rulings
              decided between {fmtDate(b.window[0])} and {fmtDate(b.window[1])} and compare with the
              list Suva's lawyers kept for those quarters ({b.gold_in_window} Federal Supreme Court
              rulings).{" "}
              <b>
                <Ui>{"Recall"}</Ui>
              </b>{" "}
              = share of Suva's rulings we flag.{" "}
              <b>
                <Ui>{"Precision"}</Ui>
              </b>{" "}
              = share of our flags that are on Suva's list. <b>F2</b> weighs recall twice, because a
              missed ruling costs more than one extra ruling to read.
            </p>
          </div>
          <Metrics
            title="Tier “highly relevant” (our hit list)"
            m={b.tier_high}
            n={b.rulings_in_window}
          />
          <Metrics
            title="Tiers “high” and “moderate” together"
            m={b.tier_high_or_moderate}
            n={b.rulings_in_window}
          />
          <Metrics
            title="Pre-filter (rules, must lose nothing)"
            m={b.prefilter}
            n={b.rulings_in_window}
          />
          {b.missed_by_high?.length > 0 && (
            <div className="card">
              <h3>Not flagged as “high”</h3>
              <p className="faint">{b.missed_by_high.join(", ")}</p>
            </div>
          )}
        </>
      )}

      <div className="card">
        <h3>
          <Ui>{"German vs French"}</Ui>
        </h3>
        <div className="faint">
          Leave-one-out: for rulings Suva summarised itself, we write DE and FR without Suva's text
          among the examples and let Apertus grade both versions against Suva's original (1–5).
          Citations are also checked automatically against the ruling.
          {k?.summary_eval_version
            ? ` Versions: German ${k.summary_eval_version.de}, French ${k.summary_eval_version.fr}; ${k.summary_eval_rubric}.`
            : ""}
        </div>
        {!se ? (
          <div className="faint">
            <Ui>{"Not evaluated yet."}</Ui>
          </div>
        ) : (
          <table className="mini" style={{ marginTop: 10 }}>
            <thead>
              <tr>
                <th>
                  <Ui>{"Criterion"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"German"}</Ui>
                </th>
                <th className="num">
                  <Ui>{"French"}</Ui>
                </th>
              </tr>
            </thead>
            <tbody>
              {JUDGE.map(([key, l]) => (
                <tr key={key}>
                  <td>{l} (1–5)</td>
                  <td className="num">
                    <b>{se.de?.judge_avg?.[key] ?? "–"}</b>
                  </td>
                  <td className="num">
                    <b>{se.fr?.judge_avg?.[key] ?? "–"}</b>
                  </td>
                </tr>
              ))}
              <tr>
                <td>References per summary (articles, E., BGE)</td>
                <td className="num">{se.de?.n_cites ?? "–"}</td>
                <td className="num">{se.fr?.n_cites ?? "–"}</td>
              </tr>
              <tr>
                <td>Suva's own references we also cite</td>
                <td className="num">{pct(se.de?.cite_recall)}</td>
                <td className="num">{pct(se.fr?.cite_recall)}</td>
              </tr>
              <tr>
                <td>
                  <Ui>{"Citations found in ruling"}</Ui>
                </td>
                <td className="num">{pct(se.de?.citations_ok)}</td>
                <td className="num">{pct(se.fr?.citations_ok)}</td>
              </tr>
              <tr>
                <td>Length relative to Suva</td>
                <td className="num">{se.de?.len_ratio}×</td>
                <td className="num">{se.fr?.len_ratio}×</td>
              </tr>
              <tr>
                <td>ROUGE-L (word overlap)</td>
                <td className="num">{se.de?.rouge_l}</td>
                <td className="num">{se.fr?.rouge_l}</td>
              </tr>
              <tr>
                <td>
                  <Ui>{"Rulings evaluated"}</Ui>
                </td>
                <td className="num">{se.de?.n}</td>
                <td className="num">{se.fr?.n}</td>
              </tr>
            </tbody>
          </table>
        )}
      </div>

      {cov && (
        <div className="card">
          <h3>
            <Ui>{"Were all rulings retrieved?"}</Ui>
          </h3>
          <p>
            {cov.total_rulings.toLocaleString("en-US")} Federal Supreme Court rulings decided
            between {fmtDate(cov.decided_from)} and {fmtDate(cov.decided_to)} (source:
            entscheidsuche.ch, the open-data mirror of the court; bger.ch as fallback). Of Suva's{" "}
            {cov.suva_listed} list entries, <b>{cov.suva_listed_found}</b> are in our data; the
            others are not Federal Supreme Court rulings
            {cov.suva_listed_missing.length ? ` (${cov.suva_listed_missing.join("; ")})` : ""}.
          </p>
          <div className="row" style={{ gap: 8 }}>
            {Object.entries(cov.per_month).map(([m, n]) => (
              <span key={m} className="tag">
                Q2 · {m}: {n}
              </span>
            ))}
            {cov.court_lists &&
              Object.entries(cov.court_lists.months).map(([m, v]) => (
                <span
                  key={"c" + m}
                  className={`tag ${v.alert ? "tier-low" : ""}`}
                  title={v.missing.join(", ")}
                >
                  published {m}: {(v.coverage * 100).toFixed(1)}% of the court&apos;s list
                  {v.alert ? " ⚠ below 99%" : ""}
                </span>
              ))}
          </div>
        </div>
      )}

      {k?.changelog?.length > 0 && (
        <div className="card">
          <h3>
            <Ui>{"Prompt and rubric versions"}</Ui>
          </h3>
          <div className="faint">
            Every change with its reason and measured effect (backtest or summary evaluation).
            Changes made under “Relevance & style” are also logged in the history.
          </div>
          <div className="timeline" style={{ marginTop: 10 }}>
            {k.changelog.map((c) => (
              <div className="tl" key={c.version}>
                <div className="tl-dot" />
                <div>
                  <b>{c.version}</b>{" "}
                  <span className="faint">
                    · {c.area} · {c.commit}
                  </span>
                  <div>{c.change}</div>
                  <div className="faint">Finding: {c.finding}</div>
                  {c.metrics?.recall_high != null && (
                    <div className="faint">
                      Recall “high” {pct(c.metrics.recall_high)} · F2 {c.metrics.f2_high} · recall
                      “high + moderate” {pct(c.metrics.recall_high_moderate)}
                    </div>
                  )}
                  {c.metrics?.de_holding != null && (
                    <div className="faint">
                      DE holding {c.metrics.de_holding} · citations {c.metrics.de_citations} · style{" "}
                      {c.metrics.de_style} | FR holding {c.metrics.fr_holding} · citations{" "}
                      {c.metrics.fr_citations} · style {c.metrics.fr_style}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
