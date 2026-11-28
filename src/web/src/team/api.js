import { useSyncExternalStore } from "react";

const isOfflineScore = (reason) =>
  reason?.trimStart().startsWith("Offline-Schätzung (kein Modell)");
const isOfflineSummary = (text) => /^\[Offline-Entwurf\s/i.test(text?.trimStart() ?? "");

function actualJudgmentData(url, data) {
  const path = url.split("?")[0];
  if (path === "/api/rulings" && Array.isArray(data)) {
    return data.map((row) =>
      isOfflineScore(row.reason)
        ? {
            ...row,
            score: null,
            reason: null,
            tier: row.override ? row.tier : null,
            model_tier: null,
            scoring_signals: null,
            confidence: null,
            edge: false,
          }
        : row,
    );
  }
  if (path.startsWith("/api/rulings/") && data?.ruling) {
    const { summary, triage } = data;
    const cleanSummary = summary && {
      ...summary,
      summary_de: isOfflineSummary(summary.summary_de) ? null : summary.summary_de,
      summary_fr: isOfflineSummary(summary.summary_fr) ? null : summary.summary_fr,
    };
    return {
      ...data,
      summary: cleanSummary?.summary_de || cleanSummary?.summary_fr ? cleanSummary : null,
      triage: isOfflineScore(triage?.reason)
        ? { override_tier: triage.override_tier, override_note: triage.override_note }
        : triage,
    };
  }
  if (path === "/api/dashboard/featured" && data?.judgment) {
    const judgment = data.judgment;
    const summary_de = isOfflineSummary(judgment.summary_de) ? null : judgment.summary_de;
    const summary_fr = isOfflineSummary(judgment.summary_fr) ? null : judgment.summary_fr;
    return {
      ...data,
      judgment: {
        ...judgment,
        summary_de,
        summary_fr,
        summary_status: summary_de || summary_fr ? judgment.summary_status : null,
      },
    };
  }
  return data;
}

async function req(method, url, body, signal) {
  const r = await fetch(url, {
    method,
    signal,
    headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });
  const ct = r.headers.get("content-type") || "";
  const data = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) {
    const detail =
      data && typeof data === "object" ? data.detail : ct.includes("text/html") ? null : data;
    throw new Error(
      Array.isArray(detail) ? detail.map((item) => item.msg).join(", ") : detail || r.statusText,
    );
  }
  if (url !== "/api/hits" && !url.startsWith("/api/hits?") && !ct.includes("json")) {
    throw new Error("Team backend returned an unexpected response.");
  }
  return method === "GET" ? actualJudgmentData(url, data) : data;
}
export const api = {
  get: (u, signal) => req("GET", u, undefined, signal),
  post: (u, b) => req("POST", u, b || {}),
  put: (u, b) => req("PUT", u, b || {}),
};
export const WINDOWS = {
  q2: { label: "Q2 2026", start: "2026-04-01", end: "2026-06-30" },
  q1: { label: "Q1 2026", start: "2026-01-01", end: "2026-03-31" },
  q4: { label: "Q4 2025", start: "2025-10-01", end: "2025-12-31" },
  all: { label: "All", start: "", end: "" },
};
export const TIER_LABEL = { high: "Highly relevant", moderate: "Moderate", low: "Low" };
export const fmtDate = (d) => (d ? d.split("-").reverse().join(".") : "–");

// Who is working: stored per browser, sent with every edit, approval, override and review (audit log).
export const getUser = () => {
  try {
    return localStorage.getItem("user") || "";
  } catch {
    return "";
  }
};
export const setUser = (u) => {
  try {
    localStorage.setItem("user", u);
    window.dispatchEvent(new Event("reviewer-change"));
  } catch {}
};
function subscribeReviewer(callback) {
  window.addEventListener("reviewer-change", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("reviewer-change", callback);
    window.removeEventListener("storage", callback);
  };
}

export function useReviewer() {
  return useSyncExternalStore(subscribeReviewer, getUser, () => "");
}

export const fmtTs = (ts) => {
  if (!ts) return "–";
  const d = new Date(ts.endsWith("Z") || ts.includes("+") ? ts : ts + "Z");
  return isNaN(d) ? ts : d.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" });
};

export const studyLink = (id) => `/study?caseId=${encodeURIComponent(id)}`;
