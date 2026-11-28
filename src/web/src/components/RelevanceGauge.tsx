import { Ui } from "@/lib/ui-language";
import type { ReactNode } from "react";

const scoreFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 });

export function RelevanceGauge({
  score,
  loading = false,
  compact = false,
}: {
  score: number | null | undefined;
  loading?: boolean;
  compact?: boolean;
}) {
  const value = typeof score === "number" && Number.isFinite(score) ? score : null;
  const label = value === null ? null : scoreFormat.format(value);
  const filledArc = value === null ? 0 : Math.min(100, Math.max(0, value)) * 3.8956;

  return (
    <div
      className={`relevance-gauge ${compact ? "relevance-gauge-compact" : "relevance-art"}`}
      role="img"
      aria-label={
        loading
          ? "Loading relevance score"
          : label === null
            ? "Relevance score unavailable"
            : `Relevance score ${label} out of 100`
      }
    >
      <svg viewBox="0 0 160 160" className="w-full" aria-hidden="true">
        <circle cx="80" cy="80" r="62" className="chart-base" />
        <circle
          cx="80"
          cy="80"
          r="62"
          className="chart-value"
          strokeDasharray={`${filledArc} 390`}
        />
      </svg>
      <div className="absolute inset-0 grid content-center text-center" aria-hidden="true">
        <span
          className={
            compact ? "text-sm font-semibold leading-none tabular-nums text-foreground" : "text-4xl"
          }
        >
          {label ?? "—"}
        </span>
        {!compact && (
          <span className="mt-1 text-[10px]">
            {loading ? "LOADING SCORE" : label === null ? "SCORE UNAVAILABLE" : "RELEVANCE / 100"}
          </span>
        )}
      </div>
    </div>
  );
}

export function JudgmentRelevance({
  score,
  reason,
  loading = false,
  badges,
  controls,
  reasonLanguage,
}: {
  score: number | null | undefined;
  reason?: string | null | undefined;
  loading?: boolean;
  badges?: ReactNode;
  controls?: ReactNode;
  reasonLanguage?: string | undefined;
}) {
  return (
    <section className="study-relevance-overview">
      <div className="min-w-0">
        <h2 className="study-relevance-heading">
          <Ui>{"Relevance to Suva"}</Ui>
        </h2>
        {badges && <div className="mt-2 flex flex-wrap items-center gap-2">{badges}</div>}
        {reason && controls && <div className="mt-3">{controls}</div>}
      </div>
      <RelevanceGauge score={score} loading={loading} compact />
      {reason ? (
        <p
          lang={reasonLanguage}
          className="col-span-2 break-words text-sm leading-6 text-foreground"
        >
          {reason}
        </p>
      ) : (
        <p className="col-span-2 text-sm text-muted-foreground">
          {loading
            ? "Loading relevance…"
            : score == null
              ? "Score unavailable."
              : "No scoring explanation available."}
        </p>
      )}
    </section>
  );
}
