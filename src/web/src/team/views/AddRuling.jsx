import { Ui } from "@/lib/ui-language";
import React, { useState } from "react";
import { api } from "../api.js";
import { isJudgmentUrl } from "@/data/historical";

export default function AddRuling({ notify, onOpen, embedded = false }) {
  const [mode, setMode] = useState("number");
  const [caseId, setCaseId] = useState("");
  const [date, setDate] = useState("");
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [summ, setSumm] = useState(true);

  const valid =
    mode === "file"
      ? Boolean(file)
      : mode === "url"
        ? isJudgmentUrl(url.trim())
        : mode === "text"
          ? Boolean(text.trim())
          : Boolean(caseId.trim());
  const go = async () => {
    setBusy(true);
    try {
      let res;
      if (mode === "file" && file) {
        const fd = new FormData();
        fd.append("file", file);
        res = await api.post(
          `/api/rulings/upload${caseId ? `?case_id=${encodeURIComponent(caseId)}` : ""}`,
          fd,
        );
        if (summ) await api.post(`/api/summarise/${res.case_id}`, {});
      } else {
        res = await api.post("/api/rulings", {
          case_id: caseId.trim() || null,
          decision_date: date || null,
          url: mode === "url" ? url.trim() : null,
          text: mode === "text" ? text : null,
          summarise: summ,
        });
      }
      notify(`${res.case_id} scored${summ ? " and summarised" : ""}`);
      onOpen(res.case_id);
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={embedded ? "stack" : "card stack max-w-[820px]"}>
      {!embedded && (
        <h2>
          <Ui>{"Add judgment"}</Ui>
        </h2>
      )}
      <div className="tabs">
        {[
          ["number", "Ruling number"],
          ["url", "bger.ch link"],
          ["text", "Paste text"],
          ["file", "Upload file"],
        ].map(([k, l]) => (
          <button
            key={k}
            className={`btn ${mode === k ? "active" : ""}`}
            onClick={() => setMode(k)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid g2">
        <label className="field">
          Ruling number
          <input
            placeholder="8C_123/2025"
            value={caseId}
            onChange={(e) => setCaseId(e.target.value)}
          />
        </label>
        {mode === "number" && (
          <label className="field">
            Decision date (optional)
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
      </div>
      {mode === "url" && (
        <label className="field">
          Link to the ruling
          <input
            placeholder="https://search.bger.ch/…highlight_docid=aza://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>
      )}
      {mode === "text" && (
        <label className="field">
          Ruling text
          <textarea
            placeholder="Paste the full ruling text here…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
      )}
      {mode === "file" && (
        <label className="field">
          File (.html or .txt)
          <input
            type="file"
            accept=".html,.htm,.txt"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </label>
      )}
      <label className="row" style={{ fontWeight: 600 }}>
        <input type="checkbox" checked={summ} onChange={(e) => setSumm(e.target.checked)} />{" "}
        summarise right away (DE + FR)
      </label>
      <div>
        <button className="btn primary" disabled={busy || !valid} onClick={go}>
          {busy ? "Processing…" : summ ? "Score and summarise" : "Score judgment"}
        </button>
      </div>
    </div>
  );
}
