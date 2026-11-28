import { Ui } from "@/lib/ui-language";
import { useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { StudySourceTabs } from "@/components/StudySourceTabs";
import { RelevancePanel } from "@/components/RelevancePanel";
import { scrollToPassage } from "@/lib/relevance-explain";
import {
  StudySummary,
  StudySummaryHeader,
  StudySummaryTexts,
  TracedSummaryParagraph,
  useSummaryTrace,
} from "@/components/StudySummary";
import { HighlightControls, HighlightResults } from "@/components/StudyHighlight";
import { useJudgmentActivity } from "@/lib/use-judgment-activity";
import { useStudyHighlight } from "@/lib/use-study-highlight";
import { StudyPanes } from "@/components/StudyPanes";
import { coveredSourcePassages, matches } from "@/lib/evidence";
import { api, fmtDate, getUser } from "../api.js";
import { Check, Paragraphs } from "../components.jsx";
import { History, ReviewPanel } from "../explain.jsx";
import { SkeletonText } from "@/components/ui/skeleton";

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

function markPassages(text, excerpts, trace, coveredExcerpts) {
  const ranges = excerpts.map(({ offset = 0, quote }) => ({
    start: offset,
    end: offset + (quote?.length ?? text.length),
    covered: coveredExcerpts.has(quote),
    traced: trace?.offset === offset && trace?.quote === quote,
  }));
  const edges = [
    ...new Set([0, text.length, ...ranges.flatMap(({ start, end }) => [start, end])]),
  ].sort((a, b) => a - b);
  return edges.slice(1).map((end, i) => {
    const start = edges[i];
    const matching = ranges.filter((item) => start >= item.start && end <= item.end);
    const content = text.slice(start, end);
    return matching.length ? (
      <mark
        key={start}
        className={matching.some(({ covered }) => covered) ? "study-covered" : undefined}
        data-study-source-match={matching.some(({ traced }) => traced) || undefined}
      >
        {content}
      </mark>
    ) : (
      content
    );
  });
}

export default function Detail({
  caseId,
  notify,
  view,
  setView,
  sourceTab,
  setSourceTab,
  layout,
  setLayout,
}) {
  const queryClient = useQueryClient();
  const [d, setD] = useState(null);
  useJudgmentActivity(d?.ruling?.case_id === caseId ? caseId : undefined);
  const [busy, setBusy] = useState("");
  const [edit, setEdit] = useState(false);
  const [de, setDe] = useState("");
  const [fr, setFr] = useState("");
  const [instruction, setInstruction] = useState("");
  const [ovTier, setOvTier] = useState("");
  const [ovNote, setOvNote] = useState("");
  const [error, setError] = useState("");
  const [trace, setTrace] = useState([]);
  const [traceMessage, setTraceMessage] = useState("");
  const sourceReader = useRef(null);
  const [x, setX] = useState(null);
  const [pendingPassage, setPendingPassage] = useState(null);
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
  useEffect(() => {
    if (!pendingPassage || sourceTab !== "original") return;
    const frame = requestAnimationFrame(() => {
      scrollToPassage(sourceReader.current, pendingPassage);
      setPendingPassage(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingPassage, sourceTab]);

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

  useEffect(() => {
    if (!trace.length || view !== "case" || sourceTab !== "original") return;
    const match = sourceReader.current?.querySelector("[data-study-source-match]");
    const pane = match?.closest(".study-pane");
    if (!pane) return;
    if (matchMedia("(max-width: 767px)").matches) {
      match.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    const position = match.getBoundingClientRect().top - pane.getBoundingClientRect().top;
    pane.scrollTo({ top: pane.scrollTop + position - pane.clientHeight / 3, behavior: "smooth" });
  }, [trace, view, sourceTab]);

  function locate(sentence, lang) {
    const evidence = matches(
      sentence,
      paragraphs,
      Boolean(r.language && r.language !== lang),
      r.language || lang,
      true,
    );
    const best = evidence[0];
    setTrace(best ? [best] : []);
    setTraceMessage(
      best
        ? "Possible source match. Verify the wording in the judgment."
        : "No matching wording found in the judgment.",
    );
    if (best) {
      setView("case");
      setSourceTab("original");
    }
    return best?.quote;
  }
  const { active, trace: traceSentence } = useSummaryTrace(locate);
  const summaryTexts = useMemo(
    () => ({
      de: (s?.summary_de ?? "").split(/\n+/).filter(Boolean),
      fr: (s?.summary_fr ?? "").split(/\n+/).filter(Boolean),
    }),
    [s?.summary_de, s?.summary_fr],
  );
  const covered = useMemo(
    () => coveredSourcePassages(paragraphs, r.language || "und", summaryTexts),
    [paragraphs, r.language, summaryTexts],
  );
  const sourceHighlight = useStudyHighlight({
    caseId,
    texts: summaryTexts,
    layout,
    sourceLanguage: r.language || "und",
    showSource: () => {
      setView("case");
      setSourceTab("original");
    },
    showSummary: () => {
      setView("notebook");
      setTrace([]);
    },
    message: setTraceMessage,
  });
  const sourceBody = () => {
    const coveredExcerpts = new Set([...covered.map(({ quote }) => quote)]);
    let passageIndex = 0;
    return sourceParts.map((part, partIndex) => {
      if (partIndex % 2 || !part) return part;
      const index = passageIndex++;
      const excerpts = [...sourceHighlight.selected, ...trace, ...covered].filter(
        (item) => item.index === index,
      );
      return (
        <span key={partIndex} data-study-source={index}>
          {excerpts.length
            ? markPassages(part, excerpts, trace[0], coveredExcerpts)
            : highlight(part, t.quotes)}
        </span>
      );
    });
  };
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
      void queryClient.invalidateQueries({ queryKey: ["judgment-users", path] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-activity"] });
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
      void queryClient.invalidateQueries({ queryKey: ["judgment-users", path] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard-activity"] });
      notify("Tier saved – it will guide future scoring");
    } catch (e) {
      notify(e.message);
    }
  };

  if (!d) {
    const recovery = error && (
      <div className="row px-6 py-4 md:px-8">
        <button className="btn" onClick={load}>
          <Ui>{"Retry"}</Ui>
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
        status={
          error ? (
            <p role="alert">{error}</p>
          ) : (
            <SkeletonText title lines={6} label={`Loading ${caseId}…`} />
          )
        }
        source={view === "case" && recovery}
        summary={
          view === "notebook" &&
          recovery && (
            <>
              <StudySummaryHeader />
              {recovery}
            </>
          )
        }
      />
    );
  }

  return (
    <>
      <StudyPanes
        view={view}
        onViewChange={setView}
        status={<p role="status">{traceMessage}</p>}
        originalUrl={r.url}
        sourceActions={<HighlightControls highlight={sourceHighlight} available={hasText} />}
        source={
          <article className="mx-auto max-w-2xl px-6 py-7 md:px-8 md:py-9">
            <Link
              to="/list"
              search={{}}
              className="block font-mono text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground"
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
            <StudySourceTabs
              value={sourceTab}
              onChange={setSourceTab}
              relevance={
                <>
                  <RelevancePanel
                    triage={t}
                    explain={x}
                    sourceLanguage={r.language}
                    onShowPassage={
                      hasText
                        ? (passage) => {
                            setPendingPassage(passage);
                            setSourceTab("original");
                          }
                        : undefined
                    }
                  />

                  {d.suva_example && d.suva_example.source === "suva" && (
                    <div className="study-relevance-section">
                      <h3>Suva's own summary (reference)</h3>
                      <div className="faint">{d.suva_example.author}</div>
                      <div
                        className={`grid ${layout === "both" ? "g2" : ""}`}
                        style={{ marginTop: 10 }}
                      >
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
                </>
              }
              original={
                <section className="pt-3">
                  <h3>Original ruling {r.language ? `(${r.language.toUpperCase()})` : ""}</h3>
                  <p className="faint">
                    {hasText
                      ? "Click text to look for related wording in the summary."
                      : "This judgment was imported from the triage export. Its full text is unavailable locally."}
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
                  {hasText && (
                    <div
                      ref={sourceReader}
                      className="study-original-text source"
                      style={{ marginTop: 12 }}
                      lang={r.language || "und"}
                      translate="no"
                      tabIndex={0}
                      aria-label="Full judgment"
                      onPointerUp={(event) =>
                        sourceHighlight.capture(event.currentTarget, {
                          x: event.clientX,
                          y: event.clientY,
                        })
                      }
                      onKeyUp={(e) => {
                        if (e.shiftKey) sourceHighlight.capture(e.currentTarget);
                      }}
                    >
                      {sourceBody()}
                    </div>
                  )}
                </section>
              }
            />
          </article>
        }
        summary={
          <StudySummary
            layout={layout}
            onLayoutChange={setLayout}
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
            <HighlightResults highlight={sourceHighlight} />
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
                <StudySummaryTexts
                  layout={layout}
                  renderText={(language) => {
                    const text = language === "de" ? de : fr;
                    const paragraphs = summaryTexts[language];
                    const setText = language === "de" ? setDe : setFr;
                    return edit ? (
                      <textarea
                        aria-label={`Text ${language.toUpperCase()}`}
                        value={text}
                        onChange={(e) => setText(e.target.value)}
                      />
                    ) : paragraphs.length ? (
                      <div className="summary">
                        {paragraphs.map((paragraph, index) => (
                          <TracedSummaryParagraph
                            key={index}
                            text={paragraph}
                            lang={language}
                            activeSentence={
                              sourceHighlight.context
                                ? sourceHighlight.context[language]
                                : active[language]
                            }
                            onTrace={(sentence, language) => {
                              sourceHighlight.clearContext();
                              traceSentence(sentence, language, summaryTexts);
                            }}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="muted">–</p>
                    );
                  }}
                />
                <div className="row mt-3">
                  {s.status === "approved" && (
                    <span className="badge-ok">
                      <Ui>{"Approved"}</Ui>
                    </span>
                  )}
                  <Check report={s.checks?.de} lang="de" />
                  <Check report={s.checks?.fr} lang="fr" />
                </div>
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
            <a
              className="btn mt-4 ml-2 inline-block"
              href={`/api/audit/${path}`}
              title="Data hash, gate, scores, prompt and model versions, reviewer actions"
            >
              <Ui>{"Download audit"}</Ui>
            </a>
          </StudySummary>
        }
      />
      <details open className="card mt-5">
        <summary className="cursor-pointer font-semibold">
          <Ui>{"Review details"}</Ui>
        </summary>
        <div className="stack mt-4">
          <div className="card stack">
            <h3>
              <Ui>{"Correct the tier"}</Ui>
            </h3>
            <div className="faint">
              Your correction and reason are used as guidance in future scoring. "Low" with a reason
              is stored as a confirmed negative, "Highly relevant" with a reason as a confirmed
              positive.
            </div>
            <select value={ovTier} onChange={(e) => setOvTier(e.target.value)}>
              <option value="">Keep model tier</option>
              <option value="high">
                <Ui>{"Highly relevant"}</Ui>
              </option>
              <option value="moderate">
                <Ui>{"Moderate"}</Ui>
              </option>
              <option value="low">
                <Ui>{"Low"}</Ui>
              </option>
            </select>
            <input
              placeholder="Reason (e.g. 'change of practice on Art. 6 para. 2 UVG')"
              value={ovNote}
              onChange={(e) => setOvNote(e.target.value)}
            />
            <button className="btn" onClick={saveOverride}>
              <Ui>{"Save"}</Ui>
            </button>
          </div>

          <ReviewPanel path={path} review={x?.review} tier={tier} onDone={loadX} notify={notify} />
          <History items={x?.history} />
        </div>
      </details>
    </>
  );
}
