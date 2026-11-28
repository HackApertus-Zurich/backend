import { Ui } from "@/lib/ui-language";
import { ExternalLink } from "lucide-react";
import type { ReactNode } from "react";
import { StudySummaryHeader } from "@/components/StudySummary";
import { Segmented } from "@/components/NotebookPane";

export type StudyPane = "case" | "notebook";

export function StudyPanes({
  view,
  onViewChange,
  source,
  summary,
  status,
  originalUrl,
  sourceActions,
}: {
  view: StudyPane;
  onViewChange: (value: StudyPane) => void;
  source?: ReactNode;
  summary?: ReactNode;
  status?: ReactNode;
  sourceActions?: ReactNode;
  originalUrl?: string | null | undefined;
}) {
  return (
    <>
      <div className="study-pane-switcher flex justify-center md:hidden">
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
          <header className="study-pane-header">
            <h2 className="pane-caption">
              <Ui>{"Source judgment"}</Ui>
            </h2>
            {originalUrl && (
              <a
                href={originalUrl}
                target="_blank"
                rel="noreferrer"
                className="soft-control ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium hover:bg-secondary"
              >
                <Ui>{"Open original judgment"}</Ui>{" "}
                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
              </a>
            )}
          </header>
          {sourceActions && <div className="study-source-actions px-5 pt-2">{sourceActions}</div>}
          {source}
        </section>
        <section
          aria-label="Notebook"
          className={`output-paper study-pane md:block ${view === "notebook" ? "block" : "hidden"}`}
        >
          {summary || <StudySummaryHeader />}
        </section>
      </div>
    </>
  );
}
