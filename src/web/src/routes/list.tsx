import { createFileRoute } from "@tanstack/react-router";
import { Segmented } from "@/components/NotebookPane";
import { TeamWorkspace } from "@/team/TeamWorkspace";
import { reviewStatuses } from "@/lib/use-notebook";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/list")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    q?: string;
    sort?: "relevance" | "decision" | "publication";
    status?: string;
    caseId?: string;
    attention?: boolean;
    source?: "local" | "team";
  } => {
    const source = search["source"];
    const status = search["status"];
    const sort = search["sort"];
    return {
      ...(search["attention"] === true ? { attention: true } : {}),
      ...(source === "team" || source === "local" ? { source } : {}),
      ...(typeof search["caseId"] === "string" && search["caseId"].length <= 80
        ? { caseId: search["caseId"] }
        : {}),
      ...(typeof search["q"] === "string" ? { q: search["q"].slice(0, 160) } : {}),
      ...(typeof status === "string" && ["All", ...reviewStatuses].includes(status)
        ? { status }
        : {}),
      ...(sort === "relevance" || sort === "decision" || sort === "publication" ? { sort } : {}),
    };
  },
  head: () => pageHead("Triage", "Review judgments from the Web dataset and Reference data set."),
  component: ListPage,
});

function ListPage() {
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  // Older dashboard and library links used status and sort without specifying a source.
  const historical =
    filters.source === "local" ||
    (!filters.source && (filters.status !== undefined || filters.sort !== undefined));

  const source = historical ? "local" : "team";

  return (
    <div className="dataset-workspace">
      <TeamWorkspace
        renderToolbar={(modelStatus) => (
          <div className="dataset-toolbar">
            <Segmented
              label="Judgment data set"
              value={source}
              options={[
                { v: "local", l: "Reference data set" },
                { v: "team", l: "Web dataset", tooltip: `Web dataset · ${modelStatus}` },
              ]}
              onChange={(value) => {
                if (value === source) return;
                void navigate({
                  search: { source: value, ...(filters.q ? { q: filters.q } : {}) },
                  resetScroll: false,
                });
              }}
            />
          </div>
        )}
        page="triage"
        caseId={filters.caseId ?? ""}
        query={filters.q ?? ""}
        historical={historical}
        attention={source === "team" && Boolean(filters.attention)}
        historicalSort={filters.sort ?? "relevance"}
        historicalStatus={filters.status ?? "All"}
      />
    </div>
  );
}
