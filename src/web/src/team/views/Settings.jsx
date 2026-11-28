import { Ui } from "@/lib/ui-language";
import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { History } from "../explain.jsx";
import { SkeletonText } from "@/components/ui/skeleton";

const PROMPT_LABEL = {
  "triage_system.md": "Relevance criteria (system prompt)",
  "triage_user.md": "Scoring format",
  "style_de.md": "Style guide German",
  "style_fr.md": "Style guide French",
  "glossary.tsv": "Glossary DE ⇄ FR (tab-separated)",
};

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)}%`);

/** Explainable weighting: move a slider, see what it does to recall/F2 on Suva's list before saving. */
function WeightsCard({ s, notify, reload }) {
  const [w, setW] = useState(s.weights);
  const [th, setTh] = useState(s.thresholds);
  const [p, setP] = useState(null);
  const [base, setBase] = useState(null);
  const [previewError, setPreviewError] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .post("/api/preview", { weights: s.weights, thresholds: s.thresholds })
      .then((result) => {
        if (active) setBase(result);
      })
      .catch(() => {
        if (active) setBase(null);
      });
    return () => {
      active = false;
    };
  }, [s.weights, s.thresholds]);
  useEffect(() => {
    let active = true;
    setPreviewError(false);
    const timer = setTimeout(() => {
      api
        .post("/api/preview", { weights: w, thresholds: th })
        .then((result) => {
          if (active) setP(result);
        })
        .catch(() => {
          if (active) {
            setP(null);
            setPreviewError(true);
          }
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [w, th]);
  const total = w.llm + w.features + w.similarity;
  const norm = (k, v) => setW({ ...w, [k]: Math.round(v * 100) / 100 });
  const save = async () => {
    if (!total) return;
    setSaving(true);
    const n = {
      llm: +(w.llm / total).toFixed(3),
      features: +(w.features / total).toFixed(3),
      similarity: +(w.similarity / total).toFixed(3),
    };
    try {
      const r = await api.put("/api/settings", { weights: n, thresholds: th });
      notify(`Weights saved · ${r.retiered} rulings re-scored`);
      reload();
    } catch (e) {
      notify(e.message);
    } finally {
      setSaving(false);
    }
  };
  const reset = () => {
    setW({ llm: 0.65, features: 0.25, similarity: 0.1 });
    setTh({ high: 64, moderate: 45 });
  };
  const M = ({ k, label }) => {
    const a = p?.backtest?.[k],
      b = base?.backtest?.[k];
    const d = (x, y) =>
      x == null || y == null || Math.abs(x - y) < 0.0005 ? "" : x > y ? " ▲" : " ▼";
    return a ? (
      <tr>
        <td>{label}</td>
        <td className="num">
          {pct(a.recall)}
          {d(a.recall, b?.recall)}
        </td>
        <td className="num">
          {pct(a.precision)}
          {d(a.precision, b?.precision)}
        </td>
        <td className="num">
          {a.f2.toFixed(2)}
          {d(a.f2, b?.f2)}
        </td>
        <td className="num">
          {a.tp}/{a.gold} · {a.predicted}
        </td>
      </tr>
    ) : null;
  };
  return (
    <div className="card settings-card">
      <h2 id="relevance-settings-title">
        <Ui>{"Relevance & style"}</Ui>
      </h2>
      <div>
        <h3 id="score-settings-title">
          <Ui>{"Relevance scoring"}</Ui>
        </h3>
        <p className="muted">
          Weights show how much each signal contributes to the score. Their shares add up to 100%.
        </p>
      </div>
      <div className="settings-control-group">
        <h4>
          <Ui>{"Score weights"}</Ui>
        </h4>
        <div className="settings-columns settings-columns-three">
          {[
            ["llm", "Apertus assessment"],
            ["features", "Rules"],
            ["similarity", "Similarity to Suva examples"],
          ].map(([key, label]) => (
            <label key={key} className="field">
              <span className="settings-range-label">
                {label}
                <output>{total ? `${Math.round((w[key] / total) * 100)}%` : "—"}</output>
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={w[key]}
                onChange={(event) => norm(key, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="settings-control-group">
        <h4>
          <Ui>{"Relevance thresholds"}</Ui>
        </h4>
        <div className="settings-columns">
          {[
            ["high", "Highly relevant", 40, 95],
            ["moderate", "Moderately relevant", 10, 80],
          ].map(([key, label, min, max]) => (
            <label key={key} className="field">
              <span className="settings-range-label">
                {label} <output>{th[key]}</output>
              </span>
              <input
                type="range"
                min={min}
                max={max}
                value={th[key]}
                onChange={(event) => setTh({ ...th, [key]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
      </div>
      <div className="settings-control-group">
        <h4>
          <Ui>{"Backtest preview"}</Ui>
        </h4>
        <p className="faint">
          Estimates performance against Suva’s Q4 2025 and Q1 2026 reference list.
        </p>
        {p ? (
          <div className="overflow-x-auto">
            <table className="mini">
              <thead>
                <tr>
                  <th scope="col">
                    <Ui>{"Relevance tier"}</Ui>
                  </th>
                  <th scope="col" className="num">
                    <Ui>{"Recall"}</Ui>
                  </th>
                  <th scope="col" className="num">
                    <Ui>{"Precision"}</Ui>
                  </th>
                  <th scope="col" className="num">
                    F2
                  </th>
                  <th scope="col" className="num">
                    <Ui>{"Found · flagged"}</Ui>
                  </th>
                </tr>
              </thead>
              <tbody>
                <M k="tier_high" label="Highly relevant" />
                <M k="tier_high_or_moderate" label="Highly and moderately relevant" />
              </tbody>
            </table>
          </div>
        ) : previewError ? (
          <p className="faint" role="status">
            <Ui>{"Preview unavailable."}</Ui>
          </p>
        ) : (
          <SkeletonText lines={3} label="Loading preview…" />
        )}
        {p?.q2 && (
          <p className="settings-preview-note">
            <strong>
              <Ui>{"Q2 2026 preview"}</Ui>
            </strong>
            <span>
              {p.q2.high} high · {p.q2.moderate} moderate · {p.q2.low} low
            </span>
            {base?.q2 && (
              <span className="faint">
                With saved settings: {base.q2.high} high · {base.q2.moderate} moderate ·{" "}
                {base.q2.low} low
              </span>
            )}
          </p>
        )}
      </div>
      <div className="row">
        <button className="btn primary" disabled={!total || saving} onClick={save}>
          {saving ? "Applying…" : "Apply weights"}
        </button>
        <button className="btn" onClick={reset}>
          <Ui>{"Reset to defaults"}</Ui>
        </button>
        {!total && <p className="faint">Set at least one weight above zero.</p>}
      </div>
    </div>
  );
}

export default function Settings({ notify, dailySettingsRevision }) {
  const [s, setS] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [prompt, setPrompt] = useState("triage_system.md");
  const [kw, setKw] = useState("");

  const load = () =>
    api
      .get("/api/settings")
      .then((x) => {
        setLoadError(false);
        setS(x);
        setKw(
          Object.entries(x.custom_keywords || {})
            .map(([k, v]) => `${k}: ${v}`)
            .join("\n"),
        );
      })
      .catch(() => setLoadError(true));
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (!dailySettingsRevision) return;
    const request = new AbortController();
    api
      .get("/api/settings", request.signal)
      .then((next) => {
        if (!request.signal.aborted)
          setS((current) => current && { ...current, history: next.history });
      })
      .catch((error) => {
        if (!request.signal.aborted) notify(error.message);
      });
    return () => request.abort();
  }, [dailySettingsRevision]);
  if (!s)
    return (
      <section id="relevance-settings" className="card" aria-label="Relevance and style">
        {loadError ? (
          <p role="status">Could not load relevance and style settings.</p>
        ) : (
          <SkeletonText title lines={5} label="Loading relevance and style settings…" />
        )}
        {loadError && (
          <button className="btn mt-3" onClick={load}>
            <Ui>{"Retry"}</Ui>
          </button>
        )}
      </section>
    );
  const set = (k, v) => setS({ ...s, [k]: v });

  const save = async (part) => {
    const body = {};
    if (part === "relevance") {
      body.custom_keywords = Object.fromEntries(
        kw
          .split("\n")
          .map((l) => l.split(":"))
          .filter((p) => p[0]?.trim())
          .map(([k, v]) => [k.trim().toLowerCase(), Number(v ?? 2) || 2]),
      );
      body.relevance_notes = s.relevance_notes;
    }
    if (part === "style") {
      body.style_note_de = s.style_note_de;
      body.style_note_fr = s.style_note_fr;
    }
    if (part === "prompt") body.prompts = { [prompt]: s.prompts[prompt] };
    try {
      const r = await api.put("/api/settings", body);
      notify(`Saved${r.retiered ? ` · ${r.retiered} rulings re-tiered` : ""}`);
      load();
    } catch (e) {
      notify(e.message);
    }
  };

  return (
    <>
      <section
        id="relevance-settings"
        className="settings-card"
        aria-labelledby="relevance-settings-title"
      >
        <WeightsCard s={s} notify={notify} reload={load} />
        <div className="settings-columns">
          <div className="card settings-card settings-edit-card">
            <h3>
              <Ui>{"Relevance guidance"}</Ui>
            </h3>
            <label className="field">
              <Ui>{"Extra keywords"}</Ui>
              <span className="faint">
                <Ui>{"One keyword per line, with a weight from 1 to 3."}</Ui>
              </span>
              <textarea
                rows={4}
                placeholder={"schleudertrauma: 3\nmilitärversicherung: 2"}
                value={kw}
                onChange={(e) => setKw(e.target.value)}
              />
            </label>
            <label className="field">
              Guidance learned from corrections ({s.relevance_notes.length})
              <textarea
                rows={4}
                value={s.relevance_notes.join("\n")}
                onChange={(e) => set("relevance_notes", e.target.value.split("\n").filter(Boolean))}
              />
            </label>
            <div className="settings-card-actions">
              <button className="btn primary" onClick={() => save("relevance")}>
                <Ui>{"Save relevance"}</Ui>
              </button>
            </div>
          </div>

          <div className="card settings-card settings-edit-card">
            <h3>
              <Ui>{"Summary style"}</Ui>
            </h3>
            <label className="field">
              <Ui>{"German summary instructions"}</Ui>
              <textarea
                rows={4}
                placeholder="Start with the outcome and include full BGE citations."
                value={s.style_note_de}
                onChange={(e) => set("style_note_de", e.target.value)}
              />
            </label>
            <label className="field">
              <Ui>{"French summary instructions"}</Ui>
              <textarea
                rows={4}
                placeholder="State the outcome of the proceedings."
                value={s.style_note_fr}
                onChange={(e) => set("style_note_fr", e.target.value)}
              />
            </label>
            <p className="faint">
              Approved summaries automatically become style examples for similar rulings.
            </p>
            <div className="settings-card-actions">
              <button className="btn primary" onClick={() => save("style")}>
                <Ui>{"Save style"}</Ui>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section
        id="model-instructions"
        className="card settings-card"
        aria-labelledby="model-instructions-title"
      >
        <div className="row spread">
          <h2 id="model-instructions-title">
            <Ui>{"Model instructions"}</Ui>
          </h2>
          <select
            aria-label="Instruction file"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          >
            {Object.keys(s.prompts).map((k) => (
              <option key={k} value={k}>
                {PROMPT_LABEL[k] || k}
              </option>
            ))}
          </select>
        </div>
        <textarea
          aria-label={PROMPT_LABEL[prompt] || prompt}
          className="settings-prompt"
          rows={10}
          value={s.prompts[prompt]}
          onChange={(e) => set("prompts", { ...s.prompts, [prompt]: e.target.value })}
        />
        <div>
          <button className="btn" onClick={() => save("prompt")}>
            <Ui>{"Save instruction"}</Ui>
          </button>
        </div>
      </section>

      <section id="settings-history" className="settings-card" aria-label="Change history">
        {s.history?.length ? (
          <History items={s.history} title="Change history" withCase />
        ) : (
          <div className="card settings-card">
            <h2>
              <Ui>{"Change history"}</Ui>
            </h2>
            <p className="faint">
              <Ui>{"No changes recorded yet."}</Ui>
            </p>
          </div>
        )}
      </section>
    </>
  );
}
