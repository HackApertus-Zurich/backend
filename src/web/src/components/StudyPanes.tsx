import type { ReactNode } from "react";
import { Segmented } from "@/components/NotebookPane";

export type StudyPane = "case" | "notebook";

export function StudyPanes({
  view,
  onViewChange,
  source,
  summary,
  status,
}: {
  view: StudyPane;
  onViewChange: (value: StudyPane) => void;
  source?: ReactNode;
  summary?: ReactNode;
  status?: ReactNode;
}) {
  return (
    <>
      <div className="mb-4 flex justify-center md:hidden">
        <Segmented
          label="Pane"
          value={view}
          onChange={onViewChange}
          options={[
            { v: "case", l: "Judgment" },
            { v: "notebook", l: "Summary" },
          ]}
        />
      </div>
      <div className="study-status text-sm text-muted-foreground">{status}</div>
      <div className="study-grid">
        <section
          aria-label="Case details"
          className={`input-glass study-pane md:block ${view === "case" ? "block" : "hidden"}`}
        >
          <div className="pane-caption">01 / SOURCE JUDGMENT</div>
          {source}
        </section>
        <section
          aria-label="Notebook"
          className={`output-paper study-pane md:block ${view === "notebook" ? "block" : "hidden"}`}
        >
          <div className="pane-caption">02 / YOUR SUMMARY</div>
          {summary}
        </section>
      </div>
    </>
  );
}
