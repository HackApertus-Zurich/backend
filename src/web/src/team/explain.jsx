import { Ui } from "@/lib/ui-language";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { JudgmentUserList } from "@/components/JudgmentUsers";
import React, { useState } from "react";
import { studyLink, api, fmtTs, useReviewer, TIER_LABEL } from "./api.js";

const PART_COLOR = { model: "var(--accent)", rules: "#206446", sim: "#7a8ca3" };

export function ConfidenceChip({ c, small }) {
  if (!c) return null;
  const cls = c.label === "high" ? "conf-high" : c.label === "medium" ? "conf-mid" : "conf-low";
  return (
    <span
      className={`conf ${cls} ${small ? "sm" : ""}`}
      title="Confidence: agreement of model and rules + distance to the cutoff"
    >
      Confidence {c.value}
      {small ? "" : ` · ${c.label}`}
    </span>
  );
}

/** "How was this score made?" – every point of the score, traceable. */
export function ScoreExplain({ x, score, signals, prefilterPass }) {
  const [open, setOpen] = useState(false);
  const hasBreakdown =
    prefilterPass != null &&
    x?.parts?.length > 0 &&
    x.parts.every((part) => Number.isFinite(signals[part.key]));
  if (!hasBreakdown) {
    return (
      <section className="study-relevance-section">
        <h3>
          <Ui>{"Score calculation"}</Ui>
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          {Number.isFinite(score) ? `Stored score: ${score}/100. ` : ""}
          Calculation details are unavailable for this judgment.
        </p>
      </section>
    );
  }
  const total = x.parts.reduce((a, p) => a + p.points, 0);
  const differs = Number.isFinite(score) && Math.abs(score - total) > 0.2;
  return (
    <section className="study-relevance-section stack">
      <h3>
        <Ui>{"Score calculation"}</Ui>
      </h3>
      <div className="stackbar" title="Share of the score">
        {x.parts.map((p) => (
          <span
            key={p.key}
            style={{
              width: `${(p.points / Math.max(total, 1)) * Math.min(100, total)}%`,
              background: PART_COLOR[p.key],
            }}
          />
        ))}
      </div>
      <table className="mini study-score-table">
        <thead>
          <tr>
            <th scope="col">
              <Ui>{"Signal"}</Ui>
            </th>
            <th scope="col">
              <Ui>{"Value"}</Ui>
            </th>
            <th scope="col">
              <Ui>{"Weight"}</Ui>
            </th>
            <th scope="col">
              <Ui>{"Points"}</Ui>
            </th>
          </tr>
        </thead>
        <tbody>
          {x.parts.map((p) => (
            <tr key={p.key}>
              <td>
                <span className="dotc" style={{ background: PART_COLOR[p.key] }} />
                <Ui>{p.label}</Ui>
              </td>
              <td className="num">{Math.round(p.value)}</td>
              <td className="num faint">× {p.weight}</td>
              <td className="num">
                <b>{p.points.toFixed(1)}</b>
              </td>
            </tr>
          ))}
          <tr className="sum">
            <td>{differs ? "Calculated score" : "Total score"}</td>
            <td />
            <td />
            <td className="num">
              <b>{differs ? total.toFixed(1) : (score ?? x.score)}</b>
            </td>
          </tr>
        </tbody>
      </table>
      {differs && (
        <p className="text-sm text-muted-foreground">
          Stored score: {score}/100. The calculation above uses the current settings.
        </p>
      )}
      <div className="faint">
        Tier: ≥ {x.thresholds.high} high · ≥ {x.thresholds.moderate} moderate · otherwise low.
        {!x.prefilter_pass && " Pre-filter not passed: at most 20 points."}
      </div>
      {x.confidence.flags.length > 0 && (
        <div className="edgebox">⚠ Edge case – please check: {x.confidence.flags.join(" · ")}</div>
      )}
      <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(!open)}>
        {open ? "Hide details" : "Details: sub-scores and rules"}
      </button>
      {open && (
        <div className="stack">
          {x.parts[0]?.sub && (
            <div className="inset">
              <b>Apertus sub-scores</b> <span className="faint">(mean = model score)</span>
              {Object.entries(x.parts[0].sub).map(([k, v]) => (
                <div key={k} className="row spread">
                  <span>{k}</span>
                  <b>{v ?? "–"}</b>
                </div>
              ))}
            </div>
          )}
          <div className="inset">
            <b>
              <Ui>{"Rules"}</Ui>
            </b>{" "}
            <span className="faint">(transparent, 0–100)</span>
            {x.rules.length === 0 ? (
              <div className="faint">No rule applies.</div>
            ) : (
              x.rules.map((r) => (
                <div key={r.label} className="row spread">
                  <span>{r.label}</span>
                  <b className={r.points < 0 ? "neg" : ""}>
                    {r.points > 0 ? "+" : ""}
                    {r.points}
                  </b>
                </div>
              ))
            )}
          </div>
          <div className="faint">
            Confidence = 50 % agreement of model and rules (
            {Math.round(x.confidence.agreement * 100)} %) + 50 % distance to the nearest cutoff (
            {x.confidence.margin} points, full from 12).
          </div>
        </div>
      )}
    </section>
  );
}

/** Four-eyes review: a second lawyer agrees or disagrees, with a comment. */
export function ReviewPanel({ path, review, tier, onDone, notify }) {
  const [comment, setComment] = useState("");
  const user = useReviewer();
  const client = useQueryClient();
  const users = useQuery({
    queryKey: ["judgment-users", path],
    queryFn: ({ signal }) => api.get(`/api/judgment-users/${path}`, signal),
  });
  const send = async (verdict) => {
    try {
      await api.post(`/api/review/${path}`, { user, verdict, comment, tier });
      setComment("");
      notify(verdict === "agree" ? "Confirmed" : "Objection recorded");
      void client.invalidateQueries({ queryKey: ["judgment-users", path] });
      void client.invalidateQueries({ queryKey: ["ranked-rulings"] });
      void client.invalidateQueries({ queryKey: ["dashboard-activity"] });
      onDone();
    } catch (e) {
      notify(e.message);
    }
  };
  const people = [...new Set([...(review?.approved_by || []), ...(review?.agree || [])])];
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>
          <Ui>{"Four-eyes review"}</Ui>
        </h3>
        <VerifiedBadge n={people.length} disputed={review?.disputed} />
      </div>
      <div className="faint">
        A second lawyer checks the tier and summary independently. Only two people agreeing counts
        as double-checked.
      </div>
      {users.data?.length ? (
        <JudgmentUserList users={users.data} />
      ) : (
        <p className="faint" role="status">
          {users.isPending
            ? "Loading user activity…"
            : users.isError
              ? "User activity unavailable."
              : "No user activity recorded."}
        </p>
      )}
      {review?.disagree?.length > 0 && (
        <div className="faint neg">Objection by: {review.disagree.join(", ")}</div>
      )}
      {!user ? (
        <div className="faint">Choose a reviewer profile in the header to submit a review.</div>
      ) : (
        <>
          <input
            placeholder={`Comment by ${user} (optional)`}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="row">
            <button className="btn primary" onClick={() => send("agree")}>
              ✓ Agree ({TIER_LABEL[tier]})
            </button>
            <button className="btn" onClick={() => send("disagree")}>
              ✗ Disagree
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function VerifiedBadge({ n, disputed, compact }) {
  if (disputed)
    return (
      <span className="vbadge disputed" title="A reviewer objected">
        ⚑ {compact ? "" : "disputed"}
      </span>
    );
  if (!n) return compact ? null : <span className="vbadge none">not checked</span>;
  return (
    <span
      className={`vbadge ${n >= 2 ? "double" : "single"}`}
      title={n >= 2 ? "checked by two people" : "checked by one person"}
    >
      {n >= 2 ? "✓✓" : "✓"} {compact ? "" : n >= 2 ? "double-checked" : "checked"}
    </span>
  );
}

const KIND = {
  summary_edit: "Summary edited",
  summary_approve: "Summary approved",
  review: "Review",
  relevance_override: "Tier changed",
  daily_settings: "Daily update settings changed",
  settings: "Settings changed",
};

/** Who did what, when and why. */
export function History({ items, title = "History", withCase }) {
  if (!items?.length)
    return (
      <div className="card">
        <h3>{title}</h3>
        <div className="faint">No changes yet.</div>
      </div>
    );
  return (
    <div className="card stack">
      <h3>{title}</h3>
      <div className="timeline">
        {items.map((h) => {
          const d = h.detail || {};
          let what = KIND[h.kind] || h.kind;
          if (h.kind === "review") what = d.verdict === "agree" ? "Confirmed" : "Objection";
          if (h.kind === "relevance_override") what = `Tier → ${TIER_LABEL[d.tier] || "model"}`;
          if (h.kind === "daily_settings") {
            const changed = d.changed ?? {};
            const fields = [
              typeof changed.enabled === "boolean" &&
                (changed.enabled ? "automatic checks on" : "automatic checks off"),
              changed.at && `time ${changed.at} Zurich`,
              changed.lookback_mode === "since_last"
                ? "since last successful run"
                : changed.lookback_days && `look back ${changed.lookback_days} days`,
              changed.summarise_tiers &&
                `summarise ${changed.summarise_tiers.map((tier) => TIER_LABEL[tier]).join(" and ") || "none"}`,
              changed.new_for_days && `new for ${changed.new_for_days} days`,
            ].filter(Boolean);
            if (fields.length) what += ` · ${fields.join(", ")}`;
          }
          if (h.kind === "summary_edit")
            what = `Edited (${Object.keys(d.changed || {})
              .join(", ")
              .toUpperCase()})${d.approved ? " and approved" : ""}`;
          return (
            <div key={h.id} className="tl">
              <div className="tl-dot" />
              <div>
                <b>{what}</b>
                {withCase && h.case_id ? (
                  <>
                    {" "}
                    ·{" "}
                    <a className="case" href={studyLink(h.case_id)}>
                      {h.case_id}
                    </a>
                  </>
                ) : null}{" "}
                <span className="faint">
                  · {d.user || "unknown"} · {fmtTs(h.ts)}
                </span>
                {(d.comment || d.note) && <div className="tl-c">“{d.comment || d.note}”</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
