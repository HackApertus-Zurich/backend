import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { CASES, type CaseRecord, type Lang } from "@/data/cases";
import { initialCaseState, type CaseState } from "./notebook";

export const reviewStatuses = ["Pending", "Agreed", "To Study", "Read"] as const;
export type ReviewStatus = (typeof reviewStatuses)[number];

export type NotebookActivity = {
  at: number;
  caseId: string;
  kind: "marked_read" | "saved_to_study" | "review_undone" | "notebook_updated" | "notebook_added";
};

const KEY = "suva-notebook-v1";
interface Persisted {
  cases: Record<string, CaseState>;
  activity: NotebookActivity[];
  added: CaseRecord[];
  selected: string;
  lang: Lang;
  savedAt: number;
  statuses: Record<string, ReviewStatus>;
  undo: { id: string; previous: ReviewStatus } | null;
}
const firstCase = CASES[0];
if (!firstCase) throw new Error("The notebook needs at least one reference case.");
const fallback: Persisted = {
  cases: {},
  activity: [],
  added: [],
  selected: firstCase.id,
  lang: "de",
  savedAt: 0,
  statuses: {},
  undo: null,
};
let state: Persisted = fallback;
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? { ...fallback, ...(JSON.parse(raw) as Persisted) } : { ...state };
  } catch {
    /* ignore */
  }
  subs.forEach((f) => f());
}
function set(next: Partial<Persisted>, persist = true) {
  state = { ...state, ...next, savedAt: persist ? Date.now() : state.savedAt };
  if (persist) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* Keep the notebook available for this session. */
    }
  }
  subs.forEach((f) => f());
}

export function useNotebook() {
  const [ready, setReady] = useState(false);
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
    () => fallback,
  );
  useEffect(() => {
    load();
    setReady(true);
  }, []);
  const record = (next: Partial<Persisted>, kind: NotebookActivity["kind"], caseId: string) =>
    set({ ...next, activity: [{ at: Date.now(), kind, caseId }, ...state.activity].slice(0, 60) });
  const all = [...CASES, ...s.added.filter((added) => !CASES.some((c) => c.id === added.id))];
  const current = all.find((c) => c.id === s.selected) ?? firstCase;
  if (!current) throw new Error("No reference case is available.");
  const caseState = s.cases[current.id] ?? initialCaseState(current);
  return {
    ready,
    cases: all,
    activity: s.activity,
    current,
    caseState,
    lang: s.lang,
    savedAt: s.savedAt,
    status: useCallback((id: string) => s.statuses[id] ?? "Pending", [s.statuses]),
    undoReview: s.undo
      ? () => {
          const undo = state.undo;
          if (!undo) return;
          record(
            { statuses: { ...state.statuses, [undo.id]: undo.previous }, undo: null },
            "review_undone",
            undo.id,
          );
        }
      : null,
    review: (id: string, status: Exclude<ReviewStatus, "Pending">) => {
      const previous = state.statuses[id] ?? "Pending";
      if (previous !== "Pending") return;
      record(
        { statuses: { ...state.statuses, [id]: status }, undo: { id, previous } },
        status === "To Study" ? "saved_to_study" : "marked_read",
        id,
      );
    },
    select: useCallback((id: string) => set({ selected: id }), []),
    setLang: useCallback((lang: Lang) => set({ lang }), []),
    update: (cs: CaseState) =>
      record({ cases: { ...state.cases, [current.id]: cs } }, "notebook_updated", current.id),
    addCase: (c: CaseRecord) => record({ added: [...state.added, c] }, "notebook_added", c.id),
  };
}
