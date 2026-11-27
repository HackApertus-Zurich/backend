import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, ExternalLink } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { StudySummary, StudySummaryTexts } from "@/components/StudySummary";
import { Button } from "@/components/ui/button";
import { StudyPanes } from "@/components/StudyPanes";
import { matches } from "@/lib/evidence";
import { api, fmtDate, getUser } from "../api.js";
import { Check, Dial, Paragraphs, TierChip } from "../components.jsx";
import { ConfidenceChip, History, ReviewPanel, ScoreExplain } from "../explain.jsx";

function highlight(text, quotes) {
  if (!text) return [];
  const marks = (quotes || []).map((q) => q.passage.slice(0, 80)).filter(Boolean);
  if (!marks.length) return [text];
  const norm = text;
  let i = 0;
  const positions = marks
    .map((m) => ({ m, at: norm.replace(/\s+/g, " ").indexOf(m) }))
    .filter((p) => p.at >= 0);
  if (!positions.length) return [text];
  // map normalised positions back onto the raw text by searching a whitespace-tolerant regex
  const out = [];
  let rest = text;
  for (const { m } of positions) {
    const re = new RegExp(
      m
        .split(/\s+/)
        .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("\\s+"),
    );
    const hit = rest.match(re);
    if (!hit) continue;
    out.push(rest.slice(0, hit.index));
    out.push(<mark key={i++}>{hit[0]}</mark>);
    rest = rest.slice(hit.index + hit[0].length);
  }
  out.push(rest);
  return out;
}

export default function Detail({ caseId, notify, view, setView, layout, setLayout }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState(false);
  const [de, setDe] = useState("");
  const [fr, setFr] = useState("");
  const [instruction, setInstruction] = useState("");
  const [reasonLang, setReasonLang] = useState("de");
  const [ovTier, setOvTier] = useState("");
  const [ovNote, setOvNote] = useState("");
  const [showText, setShowText] = useState(true);
  const [error, setError] = useState("");
  const [trace, setTrace] = useState([]);
  const [traceMessage, setTraceMessage] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const sourceReader = useRef(null);
  const sourceTextId = useId();
  const [x, setX] = useState(null);
  const [comment, setComment] = useState("");
  const path = caseId.split("/").map(encodeURIComponent).join("/");

  const load = () =>
    api
      .get(`/api/rulings/${path}`)
      .then((x) => {
        setError("");
        setD(x);
        setDe(x.summary?.summary_de || "");
        setFr(x.summary?.summary_fr || "");
        setOvTier(x.triage?.override_tier || "");
        setOvNote(x.triage?.override_note || "");
      })
      .catch((e) => setError(e.message));
  const loadX = () =>
    api
      .get(`/api/explain/${path}`)
      .then(setX)
      .catch(() => setX(null));
  useEffect(() => {
    load();
    loadX();
  }, [caseId]);

  const t = d?.triage || {};
  const s = d?.summary;
  const r = d?.ruling || {};
  const tier = t.override_tier || t.tier;
  const hasText = Boolean(r.text?.trim());
  const sourceParts = useMemo(() => (r.text || "").split(/(\n{2,})/), [r.text]);
  const paragraphs = useMemo(
    () => sourceParts.filter((part, index) => index % 2 === 0 && part !== ""),
    [sourceParts],
  );
  const body = useMemo(() => highlight(r.text, t.quotes), [r.text, t.quotes]);
  const tracedBody = () => {
    let passageIndex = 0;
    return sourceParts.map((part, partIndex) => {
      if (partIndex % 2 || !part) return part;
      const index = passageIndex++;
      const hits = trace.filter((passage) => passage.index === index);
      return (
        <span key={index} data-passage={index}>
          {hits.length
            ? highlight(
                part,
                hits.map((hit) => ({ passage: hit.quote })),
              )
            : part}
        </span>
      );
    });
  };

  const locate = (sentence, lang) => {
    const evidence = matches(
      sentence,
      paragraphs,
      Boolean(r.language && r.language !== lang),
      r.language || lang,
      true,
    );
    setTrace(evidence);
    setTraceMessage(
      evidence.length
        ? "Possible matches highlighted in the judgment."
        : "No matching wording found in the judgment.",
    );
    if (evidence.length) {
      setView("case");
      setShowText(true);
      requestAnimationFrame(() =>
        sourceReader.current
          ?.querySelector(`[data-passage="${evidence[0].index}"]`)
          ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
      );
    }
  };
  const selectExcerpt = () => {
    const selection = window.getSelection();
    if (
      selection?.anchorNode &&
      selection.focusNode &&
      sourceReader.current?.contains(selection.anchorNode) &&
      sourceReader.current.contains(selection.focusNode)
    ) {
      setExcerpt(selection.toString().trim());
    }
  };
  const append = (lang) => {
    if (!excerpt || !s) return;
    const add = (value) => [value.trim(), excerpt].filter(Boolean).join("\n\n");
    if (lang === "de") setDe(add);
    else setFr(add);
    setLayout(lang);
    setEdit(true);
    setExcerpt("");
    setView("notebook");
    setShowText(true);
    notify("Excerpt added to the editor. Save to update the draft.");
  };
  const traceSummary = (value, lang) =>
    hasText &&
    value && (
      <details className="trace-summary">
        <summary>Trace {lang.toUpperCase()} wording to judgment</summary>
        {Array.from(
          new Intl.Segmenter(lang, { granularity: "sentence" }).segment(value),
          ({ segment, index }) => (
            <button
              key={index}
              type="button"
              className="source-match"
              onClick={() => locate(segment, lang)}
            >
              {segment}
            </button>
          ),
        )}
      </details>
    );

  const summarise = async () => {
    setBusy("sum");
    try {
      await api.post(`/api/summarise/${path}`, { instruction });
      await load();
      notify("Summary created");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy("");
    }
  };
  const save = async (approve) => {
    setBusy("save");
    try {
      await api.put(`/api/summary/${path}`, {
        summary_de: de,
        summary_fr: fr,
        approve,
        user: getUser(),
        comment,
      });
      setEdit(false);
      setComment("");
      await load();
      loadX();
      notify(approve ? "Approved – now used as a style example" : "Saved");
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy("");
    }
  };
  const saveOverride = async () => {
    try {
      await api.put(`/api/triage/${path}`, { tier: ovTier || null, note: ovNote, user: getUser() });
      await load();
      loadX();
      notify("Tier saved – it will guide future scoring");
    } catch (e) {
      notify(e.message);
    }
  };

  if (!d) {
    const recovery = error && (
      <div className="row px-6 py-4 md:px-8">
        <button className="btn" onClick={load}>
          Retry
        </button>
        <Link to="/list" search={{}}>
          Back to Triage
        </Link>
      </div>
    );
    return (
      <StudyPanes
        view={view}
        onViewChange={setView}
        status={error ? <p role="alert">{error}</p> : <p role="status">Loading {caseId}…</p>}
        source={view === "case" && recovery}
        summary={view === "notebook" && recovery}
      />
    );
  }
  const f = t.features || {};
  const reasonFr = f.reason_fr;

  return (
    <>
      <StudyPanes
        view={view}
        onViewChange={setView}
        source={
          <article className="mx-auto max-w-2xl px-6 py-7 md:px-8 md:py-9">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="glass-chip inline-flex rounded-full px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                Web dataset
              </p>
              {r.url && (
                <a
                  className="soft-control ml-auto inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium hover:bg-secondary"
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open original judgment{" "}
                  <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
            <Link
              to="/list"
              search={{}}
              className="mt-6 block font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
            >
              {caseId}
            </Link>
            <h1 className="mt-2 font-display font-medium tracking-[-0.035em]">
              {r.subject || caseId}
            </h1>
            <p className="mt-4 text-sm text-muted-foreground">
              {[
                r.decision_date && `Decided ${fmtDate(r.decision_date)}`,
                r.publication_date && `Published ${fmtDate(r.publication_date)}`,
                r.legal_field,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <section className="mt-8 border-t border-border pt-5">
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="study-relevance-heading">Relevance to Suva</h2>
                {Number.isFinite(t.score) && (
                  <span className="text-xs text-muted-foreground">
                    <span className="font-display text-3xl font-medium text-accent">{t.score}</span>
                    /100
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {Number.isFinite(t.score) ? t.reason : "Relevance score unavailable."}
              </p>
              {Number.isFinite(t.score) && (
                <div
                  className="score-track mt-5"
                  role="meter"
                  aria-label="Relevance score"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={t.score}
                >
                  <span className="score-thumb" style={{ left: `${t.score}%` }} />
                </div>
              )}
            </section>
            <section className="mt-8 border-t border-border pt-5">
              <div className="row spread">
                <h3>Original ruling {r.language ? `(${r.language.toUpperCase()})` : ""}</h3>
                {hasText && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label={showText ? "Collapse judgment" : "Expand judgment"}
                    aria-expanded={showText}
                    aria-controls={sourceTextId}
                    onClick={() => setShowText((open) => !open)}
                  >
                    <ChevronDown
                      aria-hidden="true"
                      className={showText ? "rotate-180" : undefined}
                    />
                  </Button>
                )}
              </div>
              <p className="faint">
                {hasText
                  ? "Select text to propose an excerpt for a draft. Quoted passages are highlighted."
                  : "This judgment was imported from the triage export. Its full text is unavailable locally."}
              </p>
              <p className="faint" role="status">
                {traceMessage}
              </p>
              {trace.length > 0 && (
                <button
                  className="btn sm"
                  onClick={() => {
                    setTrace([]);
                    setTraceMessage("");
                  }}
                >
                  Clear matches
                </button>
              )}
              {excerpt && s && (
                <div className="inset mt-3">
                  <p className="faint">Selected excerpt</p>
                  <blockquote className="quote">{excerpt}</blockquote>
                  <div className="row">
                    <button className="btn sm" onClick={() => append("de")}>
                      Add to DE editor
                    </button>
                    <button className="btn sm" onClick={() => append("fr")}>
                      Add to FR editor
                    </button>
                    <button className="btn sm" onClick={() => setExcerpt("")}>
                      Discard
                    </button>
                  </div>
                </div>
              )}
              {hasText && (
                <div
                  id={sourceTextId}
                  hidden={!showText}
                  ref={sourceReader}
                  className="study-original-text source"
                  style={{ marginTop: 12 }}
                  lang={r.language || "und"}
                  translate="no"
                  tabIndex={0}
                  aria-label="Full judgment"
                  onPointerUp={selectExcerpt}
                  onKeyUp={(e) => {
                    if (e.shiftKey) selectExcerpt();
                  }}
                >
                  {trace.length ? tracedBody() : body}
                </div>
              )}
            </section>
          </article>
        }
        summary={
          <StudySummary
            layout={layout}
            onLayoutChange={setLayout}
            status={s?.status === "approved" && <span className="badge-ok">· approved</span>}
            onEdit={s && !edit && !busy ? () => setEdit(true) : undefined}
            editActions={
              edit
                ? {
                    accept: () => void save(false),
                    cancel: () => {
                      setEdit(false);
                      setDe(s?.summary_de || "");
                      setFr(s?.summary_fr || "");
                    },
                    disabled: Boolean(busy),
                  }
                : undefined
            }
          >
            {!s && !busy && (
              <div className="empty">
                No summary yet.
                <br />
                <br />
                <button className="btn primary" disabled={!hasText} onClick={summarise}>
                  Write German and French
                </button>
              </div>
            )}
            {busy === "sum" && (
              <div className="empty">
                Apertus is writing the German and French versions… (about 1 minute)
              </div>
            )}
            {s && busy !== "sum" && (
              <>
                <div className="row" style={{ margin: "8px 0 14px" }}>
                  <Check report={s.checks?.de} lang="de" />{" "}
                  <Check report={s.checks?.fr} lang="fr" />
                </div>
                <StudySummaryTexts
                  layout={layout}
                  renderText={(language) => {
                    const text = language === "de" ? de : fr;
                    const saved = language === "de" ? s.summary_de : s.summary_fr;
                    const setText = language === "de" ? setDe : setFr;
                    return edit ? (
                      <textarea
                        aria-label={`Text ${language.toUpperCase()}`}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                      />
                    ) : (
                      <>
                        <Paragraphs text={saved} />
                        {traceSummary(saved, language)}
                      </>
                    );
                  }}
                />
                <div className="row spread" style={{ marginTop: 16 }}>
                  <div className="row">
                    <input
                      placeholder="Instruction, e.g. 'shorter' or 'focus on E. 4'"
                      value={instruction}
                      onChange={(e) => setInstruction(e.target.value)}
                      className="w-72"
                    />
                    <button
                      className="btn"
                      disabled={!!busy || edit || !hasText}
                      onClick={summarise}
                    >
                      Regenerate
                    </button>
                  </div>
                  <div className="row">
                    <input
                      placeholder="Comment on edit / approval"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      className="w-56"
                    />
                    <button className="btn primary" disabled={!!busy} onClick={() => save(true)}>
                      Approve
                    </button>
                  </div>
                </div>
              </>
            )}

            {s && (
              <a
                className="btn mt-4 inline-block"
                href={`/api/export/summary/${path}`}
                target="_blank"
                rel="noreferrer"
              >
                Export (Suva format)
              </a>
            )}
          </StudySummary>
        }
      />
      <details className="card mt-5">
        <summary className="cursor-pointer font-semibold">Review details</summary>
        <div className="stack team-explanation">
          <div className="card">
            <div className="row" style={{ gap: 18 }}>
              {Number.isFinite(t.score) ? (
                <Dial score={t.score} tier={tier} />
              ) : (
                <span className="faint">Relevance score unavailable.</span>
              )}
              <div className="stack" style={{ marginTop: 0 }}>
                <TierChip tier={tier} override={!!t.override_tier} />
                <ConfidenceChip c={x?.confidence} />
                <div className="faint">
                  Model {t.llm_score != null ? Math.round(t.llm_score) : "–"} · rules{" "}
                  {f.feature_score != null ? Math.round(f.feature_score) : "–"} · similarity{" "}
                  {f.sim_score != null ? Math.round(f.sim_score) : "–"}
                </div>
              </div>
            </div>
            <div className="row spread" style={{ marginTop: 16 }}>
              <h3>Why relevant?</h3>
              {reasonFr && (
                <div className="tabs">
                  <button
                    className={`btn sm ${reasonLang === "de" ? "active" : ""}`}
                    onClick={() => setReasonLang("de")}
                  >
                    DE
                  </button>
                  <button
                    className={`btn sm ${reasonLang === "fr" ? "active" : ""}`}
                    onClick={() => setReasonLang("fr")}
                  >
                    FR
                  </button>
                </div>
              )}
            </div>
            <p>{reasonLang === "fr" && reasonFr ? reasonFr : t.reason}</p>
            {(t.quotes || []).map((q, i) => (
              <div className="quote" key={i}>
                «{q.passage}»{" "}
                {q.consideration && <span className="faint">(E. {q.consideration})</span>}
              </div>
            ))}
            <div style={{ marginTop: 8 }}>
              {(t.topics || []).map((x) => (
                <span key={x} className="tag">
                  {x}
                </span>
              ))}
            </div>
            <dl className="kv" style={{ marginTop: 14 }}>
              <dt>Suva is party</dt>
              <dd>{f.suva_party ? "yes" : "no"}</dd>
              <dt>UVG/UVV articles</dt>
              <dd>{f.uvg_articles ?? "–"}</dd>
              <dt>Chamber</dt>
              <dd>{f.chamber || "–"}</dd>
              <dt>Pre-filter</dt>
              <dd>{t.prefilter_pass ? "passed" : "not passed"}</dd>
            </dl>
          </div>

          <ScoreExplain x={x} />

          <div className="card stack">
            <h3>Correct the tier</h3>
            <div className="faint">
              Your correction and reason are used as guidance in future scoring.
            </div>
            <select value={ovTier} onChange={(e) => setOvTier(e.target.value)}>
              <option value="">Keep model tier</option>
              <option value="high">Highly relevant</option>
              <option value="moderate">Moderate</option>
              <option value="low">Low</option>
            </select>
            <input
              placeholder="Reason (e.g. 'change of practice on Art. 6 para. 2 UVG')"
              value={ovNote}
              onChange={(e) => setOvNote(e.target.value)}
            />
            <button className="btn" onClick={saveOverride}>
              Save
            </button>
          </div>

          <ReviewPanel path={path} review={x?.review} tier={tier} onDone={loadX} notify={notify} />
          <History items={x?.history} />
        </div>

        {d.suva_example && d.suva_example.source === "suva" && (
          <div className="card">
            <h3>Suva's own summary (reference)</h3>
            <div className="faint">{d.suva_example.author}</div>
            <div className={`grid ${layout === "both" ? "g2" : ""}`} style={{ marginTop: 10 }}>
              {layout !== "fr" && (
                <div className="inset">
                  <Paragraphs text={d.suva_example.text_de} />
                </div>
              )}
              {layout !== "de" && (
                <div className="inset">
                  <Paragraphs text={d.suva_example.text_fr} />
                </div>
              )}
            </div>
          </div>
        )}
      </details>
    </>
  );
}
