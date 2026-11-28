import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import { Check, CircleDot, Minus, X } from "lucide-react";
import { RelevanceGauge } from "@/components/RelevanceGauge";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DEFAULT_THRESHOLDS,
  keyFacts,
  legalIssues,
  scoringStages,
  tierFor,
  type Check as SignalCheck,
  type Explain,
  type Stage,
  type Tier,
  type TriageRow,
} from "@/lib/relevance-explain";
import { REL_TEXT, translateFlag, type RelText } from "@/lib/relevance-i18n";
import { useUiLanguage } from "@/lib/ui-language";

const HOW_OPEN_KEY = "relevance-how-open";

function CheckIcon({ state, L }: { state: SignalCheck["state"]; L: RelText }) {
  const Icon =
    state === "yes" ? Check : state === "partial" ? CircleDot : state === "against" ? X : Minus;
  return (
    <span className={`why-icon why-icon-${state}`} role="img" aria-label={L.state[state]}>
      <Icon size={12} strokeWidth={2.75} aria-hidden="true" />
    </span>
  );
}

function Points({ points, L }: { points?: number | undefined; L: RelText }) {
  return (
    <Hint text={L.hint.points}>
      <span className="rel-hint-plain" tabIndex={0}>
        {points === undefined || points === 0 ? (
          <span className="why-points why-points-zero">0</span>
        ) : (
          <span className={`why-points ${points < 0 ? "why-points-neg" : ""}`}>
            {points > 0 ? "+" : "−"}
            {Math.abs(points)}
          </span>
        )}
      </span>
    </Hint>
  );
}

const fmtDate = (iso: string | null | undefined, locale: string) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
};

const n1 = (v: number | null | undefined) => (typeof v === "number" ? v.toFixed(1) : "–");
const n0 = (v: number | null | undefined) => (typeof v === "number" ? String(Math.round(v)) : "–");

/** Hover (or keyboard focus) hint that explains what a field means. */
function Hint({ text, children }: { text?: string | undefined; children: ReactElement }) {
  if (!text) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top" className="rel-hint-content">
        {text}
      </TooltipContent>
    </Tooltip>
  );
}

/** "How is this calculated?": a closed-by-default explanation under each number. */
function Explainer({ L, children }: { L: RelText; children: ReactNode }) {
  return (
    <details className="rel-explain">
      <summary>{L.howCalculated}</summary>
      <div className="rel-explain-body">{children}</div>
    </details>
  );
}

function passReason(t: TriageRow, L: RelText): string {
  const f = t.features ?? {};
  const r = L.ex.passReason;
  if (!t.prefilter_pass) return r.none;
  if (f.chamber === "8C") return r.chamber8C;
  if (f.chamber === "9C" || f.iv_field) return r.iv;
  if (f.suva_party) return r.party;
  if (f.field_hit) return r.field;
  if ((f.uvg_articles ?? 0) > 0) return r.articles;
  return r.terms;
}

function StageExplanation({
  stage,
  t,
  ruleSum,
  L,
}: {
  stage: Stage;
  t: TriageRow;
  ruleSum: string;
  L: RelText;
}) {
  const f = t.features ?? {};
  const pct = Math.round(stage.weight * 100);
  const weighted = (
    <p className="rel-math">
      {n0(stage.value)} × {stage.weight} = <b>{n1(stage.points)}</b> {L.ex.points}
    </p>
  );
  if (stage.key === "rules") {
    return (
      <Explainer L={L}>
        <p>{L.ex.rulesIntro}</p>
        <p className="rel-math">
          {ruleSum} = <b>{n0(stage.value)}</b> {L.ex.of100}
        </p>
        {t.prefilter_pass ? (
          <>
            <p>{L.ex.rulesWeight(pct, pct)}</p>
            {weighted}
          </>
        ) : (
          <p>{L.ex.rulesCapped(n0(stage.value), n1(stage.points))}</p>
        )}
      </Explainer>
    );
  }
  if (stage.key === "model") {
    const ratings = [f.llm_overall, f.topic_fit, f.guidance].filter(
      (v): v is number => typeof v === "number",
    );
    return (
      <Explainer L={L}>
        <p>{L.ex.modelIntro(t.model ?? null)}</p>
        <ul>
          <li>
            <b>{L.ex.overall}</b> {n0(f.llm_overall)}
          </li>
          <li>
            <b>{L.ex.fit}</b> {n0(f.topic_fit)}. {L.ex.fitText}
          </li>
          <li>
            <b>{L.ex.guidance}</b> {n0(f.guidance)}. {L.ex.guidanceText}
          </li>
        </ul>
        <p>{L.ex.average}</p>
        <p className="rel-math">
          ({ratings.map(n0).join(" + ")}) / {ratings.length} = <b>{n0(stage.value)}</b>
        </p>
        <p>{L.ex.weight(pct, pct)}</p>
        {weighted}
        <p>{L.ex.quotesReal}</p>
      </Explainer>
    );
  }
  return (
    <Explainer L={L}>
      <p>{L.ex.simIntro}</p>
      {typeof f.similarity === "number" && (
        <>
          <p>{L.ex.simScale(n1(f.similarity))}</p>
          <p className="rel-math">
            min(100, {n1(f.similarity)} × 4) = <b>{n0(stage.value)}</b>
          </p>
        </>
      )}
      <p>{L.ex.weight(pct, pct)}</p>
      {weighted}
    </Explainer>
  );
}

/**
 * The relevance of a ruling for Suva, laid out for lawyers who read many rulings a day:
 * verdict → key legal issues and facts (scan) → why it matters (read) → decisive passages (evidence)
 * → how the system decided (audit: every stage, point and threshold the backend used).
 * All texts follow the interface language (EN/DE/FR, see lib/relevance-i18n).
 */
export function RelevancePanel({
  triage: t,
  explain: x,
  loading = false,
  sourceLanguage,
  onShowPassage,
}: {
  triage: TriageRow | null | undefined;
  explain?: Explain | null | undefined;
  loading?: boolean;
  sourceLanguage?: string | null | undefined;
  onShowPassage?: ((passage: string) => void) | undefined;
}) {
  const { language } = useUiLanguage();
  const L = REL_TEXT[language] ?? REL_TEXT.en;
  // the reason exists in German and French; follow the interface language where it can
  const [lang, setLang] = useState<"de" | "fr">(language === "fr" ? "fr" : "de");
  useEffect(() => setLang(language === "fr" ? "fr" : "de"), [language]);
  const [howOpen, setHowOpen] = useState(true);
  useEffect(() => {
    if (typeof window !== "undefined" && window.localStorage.getItem(HOW_OPEN_KEY) === "0")
      setHowOpen(false);
  }, []);

  const score = typeof t?.score === "number" ? t.score : null;
  if (loading || score === null || !t) {
    return (
      <section className="rel-panel">
        <div className="rel-verdict">
          <div>
            <h2 className="rel-heading">{L.heading}</h2>
            <p className="rel-muted">{loading ? L.loading : L.unscored}</p>
          </div>
          <RelevanceGauge score={null} loading={loading} compact />
        </div>
      </section>
    );
  }

  const f = t.features ?? {};
  const th = x?.thresholds ?? DEFAULT_THRESHOLDS;
  const modelTier = (t.tier as Tier) || tierFor(score, th);
  const tier = (t.override_tier as Tier) || modelTier;
  const overridden = Boolean(t.override_tier && t.override_tier !== t.tier);
  const conf = x?.confidence;
  const review = x?.review;
  const topics = legalIssues(t.topics, f);
  const facts = keyFacts(t, L);
  const quotes = t.quotes ?? [];
  const reasonFr = f.reason_fr || null;
  const reason = lang === "fr" && reasonFr ? reasonFr : t.reason;
  const stages = scoringStages(t, x, L);
  const shownTotal = stages.reduce((sum, s) => sum + (s.points ?? 0), 0);
  const weightsChanged = Math.abs(shownTotal - score) > 0.2;
  const scoredOn = fmtDate(t.updated_at, L.locale);
  const rulePoints = (stages.find((s) => s.key === "rules")?.checks ?? [])
    .map((c) => c.points ?? 0)
    .filter((v) => v !== 0);
  const ruleSum = rulePoints.length
    ? rulePoints
        .map((v, i) => (i === 0 ? String(v) : v < 0 ? `− ${Math.abs(v)}` : `+ ${v}`))
        .join(" ")
    : "0";
  const weightOf = (key: Stage["key"]) => stages.find((s) => s.key === key)?.weight ?? 0;
  const tierName = (k: string) => L.tier[k as Tier] ?? k;
  const tierHint = (k: string) =>
    k === "high"
      ? L.hint.tierHigh(th.high)
      : k === "moderate"
        ? L.hint.tierModerate(th.moderate, th.high)
        : L.hint.tierLow(th.moderate);
  const marginPct = conf ? Math.round(Math.min(1, conf.margin / 12) * 100) : 0;
  const agreePct = conf ? Math.round(conf.agreement * 100) : 0;
  const hasModel = typeof t.llm_score === "number";

  return (
    <TooltipProvider delayDuration={200}>
      <section className="rel-panel" aria-labelledby="rel-heading">
        {/* 1 · Verdict */}
        <div className="rel-verdict">
          <div className="min-w-0">
            <h2 id="rel-heading" className="rel-heading">
              {L.heading}
            </h2>
            <div className="rel-badges">
              <Hint text={overridden ? `${tierHint(tier)} ${L.hint.override}` : tierHint(tier)}>
                <span className={`rel-tier rel-tier-${tier} rel-hint`} tabIndex={0}>
                  <span className="rel-dot" aria-hidden="true" />
                  {tierName(tier)}
                  {overridden && ` · ${L.setByLawyer}`}
                </span>
              </Hint>
              {conf && (
                <Hint text={L.hint.confidence}>
                  <span
                    tabIndex={0}
                    className={`rel-pill rel-hint ${conf.label === "high" ? "rel-pill-good" : conf.label === "medium" ? "" : "rel-pill-warn"}`}
                  >
                    {L.confidence(conf.value)}
                  </span>
                </Hint>
              )}
              {review?.disputed ? (
                <Hint text={L.hint.disputed}>
                  <span className="rel-pill rel-pill-warn rel-hint" tabIndex={0}>
                    {L.disputed}
                  </span>
                </Hint>
              ) : review?.double_checked ? (
                <Hint text={L.hint.doubleChecked}>
                  <span className="rel-pill rel-pill-good rel-hint" tabIndex={0}>
                    {L.doubleChecked}
                  </span>
                </Hint>
              ) : review?.verified ? (
                <Hint text={L.hint.verified}>
                  <span className="rel-pill rel-pill-good rel-hint" tabIndex={0}>
                    {L.verified}
                  </span>
                </Hint>
              ) : null}
              {conf?.edge && (
                <Hint text={L.hint.edge}>
                  <span className="rel-pill rel-pill-warn rel-hint" tabIndex={0}>
                    {L.edge}
                  </span>
                </Hint>
              )}
            </div>
          </div>
          <Hint text={L.hint.score}>
            <span className="rel-hint-plain" tabIndex={0}>
              <RelevanceGauge score={score} compact />
            </span>
          </Hint>
        </div>

        {/* 2 · Scan: legal issues and key facts */}
        {topics.length > 0 && (
          <div className="rel-block">
            <Hint text={L.hint.issues}>
              <h3 className="rel-kicker rel-hint" tabIndex={0}>
                {L.keyIssues}
              </h3>
            </Hint>
            <ul className="rel-topics" aria-label={L.keyIssues}>
              {topics.map((topic) => (
                <Hint key={topic} text={L.hint.issue}>
                  <li lang="de">{topic}</li>
                </Hint>
              ))}
            </ul>
          </div>
        )}
        {facts.length > 0 && (
          <ul className="rel-facts" aria-label={L.keyFacts}>
            {facts.map((fact) => (
              <Hint key={fact.key} text={fact.hint}>
                <li className={`rel-fact rel-fact-${fact.state} rel-hint`} tabIndex={0}>
                  <CheckIcon state={fact.state} L={L} />
                  {fact.label}
                </li>
              </Hint>
            ))}
          </ul>
        )}

        {/* 3 · Read: why it matters */}
        {reason && (
          <div className="rel-block">
            <div className="rel-row">
              <Hint text={L.hint.why}>
                <h3 className="rel-kicker rel-hint" tabIndex={0}>
                  {L.why}
                </h3>
              </Hint>
              {reasonFr && (
                <div className="rel-lang" role="group" aria-label={L.reasonLanguage}>
                  {(["de", "fr"] as const).map((l) => (
                    <button
                      key={l}
                      type="button"
                      aria-pressed={lang === l}
                      onClick={() => setLang(l)}
                    >
                      {l.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="rel-reason" lang={reasonFr ? lang : "de"}>
              {reason}
            </p>
          </div>
        )}
        {overridden && t.override_note && (
          <p className="rel-note">
            <b>{L.lawyerNote}</b> {t.override_note}{" "}
            <span className="rel-muted">{L.modelSaid(tierName(modelTier))}</span>
          </p>
        )}

        {/* 4 · Evidence: decisive passages */}
        {quotes.length > 0 && (
          <div className="rel-block">
            <Hint text={L.hint.passages}>
              <h3 className="rel-kicker rel-hint" tabIndex={0}>
                {L.passages}
              </h3>
            </Hint>
            <div className="rel-quotes">
              {quotes.map((quote, index) => (
                <blockquote key={index} lang={sourceLanguage ?? undefined} translate="no">
                  <p>«{quote.passage}»</p>
                  <footer>
                    <span>
                      {quote.consideration ? L.consideration(quote.consideration) : L.quoted}
                      {L.checkedQuote}
                    </span>
                    {onShowPassage && (
                      <button
                        type="button"
                        className="rel-link"
                        onClick={() => onShowPassage(quote.passage)}
                      >
                        {L.showInJudgment}
                      </button>
                    )}
                  </footer>
                </blockquote>
              ))}
            </div>
          </div>
        )}

        {/* 5 · Audit: how the system decided */}
        <details
          className="rel-how"
          open={howOpen}
          onToggle={(event) => {
            const open = event.currentTarget.open;
            setHowOpen(open);
            window.localStorage.setItem(HOW_OPEN_KEY, open ? "1" : "0");
          }}
        >
          <summary>
            <span className="rel-kicker">{L.how}</span>
            <span className="rel-muted">
              {stages.length === 1 ? L.rulesOnly : L.independentChecks(stages.length)} →{" "}
              {score.toFixed(1)}
            </span>
          </summary>

          <p className="rel-how-intro">
            {t.prefilter_pass ? (
              <>
                {L.introFormula}{" "}
                <span className="rel-math-inline">
                  {L.formula(weightOf("model"), weightOf("rules"), weightOf("sim"))}
                </span>
                .
              </>
            ) : (
              L.introCapped
            )}{" "}
            {L.introClick}
          </p>

          <ol className="rel-stages">
            <li
              className={`rel-stage rel-stage-gate ${t.prefilter_pass ? "" : "rel-stage-failed"}`}
            >
              <div className="rel-stage-head">
                <span className="rel-step">0</span>
                <Hint text={L.hint.gate}>
                  <span className="rel-stage-title rel-hint" tabIndex={0}>
                    {L.prefilter}
                  </span>
                </Hint>
                <span className="rel-stage-math">{t.prefilter_pass ? L.passed : L.notPassed}</span>
              </div>
              <p className="rel-stage-desc">{t.prefilter_pass ? L.gatePassed : L.gateFailed}</p>
              <Explainer L={L}>
                <p>{L.ex.gateIntro}</p>
                <ul>
                  {L.ex.gateRules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
                <p>
                  {passReason(t, L)} {L.ex.gateTuned}
                </p>
                <p>
                  <b>{L.ex.otherInsurersTitle}</b> {L.ex.otherInsurers}
                </p>
              </Explainer>
            </li>
            {stages.map((stage, index) => (
              <li key={stage.key} className={`rel-stage rel-stage-${stage.key}`}>
                <div className="rel-stage-head">
                  <span className="rel-step">{index + 1}</span>
                  <Hint text={L.hint[stage.key]}>
                    <span className="rel-stage-title rel-hint" tabIndex={0}>
                      {stage.title}
                    </span>
                  </Hint>
                  {stage.value !== null && (
                    <Hint text={L.hint.stageMath}>
                      <span className="rel-stage-math rel-hint" tabIndex={0}>
                        {t.prefilter_pass
                          ? L.stageMath(Math.round(stage.value), stage.weight)
                          : L.stageCapped(Math.round(stage.value))}
                        <b>{stage.points?.toFixed(1)}</b>
                      </span>
                    </Hint>
                  )}
                </div>
                <p className="rel-stage-desc">{stage.description}</p>
                {stage.checks.length > 0 && (
                  <ul className="rel-checks">
                    {stage.checks.map((check) => (
                      <li key={check.key} className={`rel-check rel-check-${check.state}`}>
                        <CheckIcon state={check.state} L={L} />
                        <span className="rel-check-body">
                          <span>{check.label}</span>
                          {check.chips && check.chips.length > 0 && (
                            <span className="rel-keywords" lang="de">
                              {check.chips.map((chip) => (
                                <Hint key={chip} text={L.hint.keyword}>
                                  <mark>{chip}</mark>
                                </Hint>
                              ))}
                            </span>
                          )}
                          {check.detail && <span className="rel-check-detail">{check.detail}</span>}
                        </span>
                        {stage.key === "rules" && <Points points={check.points} L={L} />}
                      </li>
                    ))}
                  </ul>
                )}
                <StageExplanation stage={stage} t={t} ruleSum={ruleSum} L={L} />
              </li>
            ))}
          </ol>

          <div className="rel-total">
            <span>
              {stages.length > 1
                ? `${stages.map((s) => s.points?.toFixed(1)).join(" + ")} = `
                : `${L.score} `}
              <b>{weightsChanged ? shownTotal.toFixed(1) : score.toFixed(1)}</b>
            </span>
            <span className={`rel-tier rel-tier-${modelTier}`}>{tierName(modelTier)}</span>
          </div>
          <p className="rel-stage-desc">
            {L.cutoffs(th.high, th.moderate)}
            {weightsChanged && L.weightsChanged(score.toFixed(1))}
          </p>
          <Explainer L={L}>
            <p>{L.ex.totalIntro}</p>
            <p className="rel-math">
              {stages.map((s) => `${n1(s.points)} (${L.stageShort[s.key]})`).join(" + ")} ={" "}
              <b>{score.toFixed(1)}</b>
            </p>
            <p>
              {L.ex.tierRule(th.high, th.moderate)}{" "}
              {L.ex.tierHere(score.toFixed(1), th.high, th.moderate, score)}
            </p>
            <p>{L.ex.chosen(th.high)}</p>
          </Explainer>

          {conf && (
            <div className="rel-conf">
              <p>
                {L.confidenceLine(
                  conf.value,
                  hasModel ? L.agreeModel(agreePct) : L.agreeFixed(agreePct),
                  conf.margin,
                )}
              </p>
              {conf.flags.length > 0 && (
                <p className="rel-edge">
                  {L.pleaseCheck} {conf.flags.map((flag) => translateFlag(flag, L)).join(" · ")}
                </p>
              )}
              <Explainer L={L}>
                <p>{L.ex.confIntro}</p>
                <ol>
                  <li>
                    <b>{L.ex.agreement}</b>{" "}
                    {hasModel ? (
                      <>
                        {L.ex.agreementText(n0(t.llm_score), n0(f.feature_score))}{" "}
                        <span className="rel-math-inline">
                          1 − |{n0(t.llm_score)} − {n0(f.feature_score)}| / 100 = {agreePct} %
                        </span>
                      </>
                    ) : (
                      L.ex.agreementFixed
                    )}
                  </li>
                  <li>
                    <b>{L.ex.margin}</b> {L.ex.marginText(conf.margin)}{" "}
                    <span className="rel-math-inline">
                      min(1, {conf.margin} / 12) = {marginPct} %
                    </span>
                  </li>
                </ol>
                <p className="rel-math">
                  ({agreePct} % + {marginPct} %) / 2 = <b>{conf.value}</b>
                </p>
                <p>{L.ex.edgeRule}</p>
              </Explainer>
            </div>
          )}

          <p className="rel-provenance">
            {L.scoredBy(t.model && t.model !== "rules" ? t.model : null, scoredOn)}
          </p>
        </details>
      </section>
    </TooltipProvider>
  );
}
