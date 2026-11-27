import React from "react";
import { TIER_LABEL } from "./api.js";

export function TierChip({ tier, override }) {
  return (
    <span className={`chip tier-${tier}`} title={override ? "changed by a lawyer" : "model"}>
      <span className="dot" />
      {TIER_LABEL[tier] || tier}
      {override ? " ✎" : ""}
    </span>
  );
}

const TIER_COLOR = { high: "var(--high)", moderate: "var(--moderate)", low: "var(--low)" };
const colorFor = (tier, s) =>
  TIER_COLOR[tier] || (s >= 64 ? "var(--high)" : s >= 45 ? "var(--moderate)" : "var(--low)");

// Colour follows the (possibly overridden) tier, so bar, dial and chip never disagree.
export function ScoreBar({ score, tier }) {
  const s = Math.max(0, Math.min(100, score || 0));
  const color = colorFor(tier, s);
  return (
    <div className="row" style={{ gap: 8, flexWrap: "nowrap" }}>
      <div className="bar">
        <span style={{ width: `${s}%`, background: color }} />
      </div>
      <b style={{ minWidth: 28 }}>{Math.round(s)}</b>
    </div>
  );
}

export function Dial({ score, tier }) {
  const s = Math.max(0, Math.min(100, score || 0));
  const color = colorFor(tier, s);
  return (
    <div
      className="dial"
      style={{ background: `conic-gradient(${color} ${s * 3.6}deg, transparent 0)` }}
    >
      <div className="inner" style={{ background: "var(--surface)" }}>
        {Math.round(s)}
      </div>
    </div>
  );
}

export function Paragraphs({ text }) {
  if (!text) return <p className="muted">–</p>;
  return (
    <div className="summary">
      {text
        .split(/\n+/)
        .filter(Boolean)
        .map((p, i) => (
          <p key={i}>{p}</p>
        ))}
    </div>
  );
}

export function Toast({ msg }) {
  return msg ? <div className="toast">{msg}</div> : null;
}

export function Check({ report, lang }) {
  if (!report) return null;
  const bad = report.missing_considerations?.length || report.outcome_conflict;
  return (
    <span className={bad ? "badge-warn" : "badge-ok"} title={JSON.stringify(report, null, 1)}>
      {bad
        ? `⚠ ${lang.toUpperCase()}: ${report.missing_considerations?.length ? "consideration " + report.missing_considerations.join(", ") + " not in ruling" : "check outcome"}`
        : `✓ ${lang.toUpperCase()}: ${(report.cited_considerations?.length || 0) + (report.cited_articles?.length || 0)} citations verified · ${report.words} words`}
    </span>
  );
}
