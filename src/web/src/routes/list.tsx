import { createFileRoute } from "@tanstack/react-router";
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
    source?: "local" | "team";
  } => {
    const source = search["source"];
    const status = search["status"];
    const sort = search["sort"];
    return {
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
  // Older dashboard and library links used status and sort without specifying a source.
  const historical =
    filters.source === "local" ||
    (!filters.source && (filters.status !== undefined || filters.sort !== undefined));

  return (
    <TeamWorkspace
      page="triage"
      caseId={filters.caseId ?? ""}
      query={filters.q ?? ""}
      historical={historical}
      historicalSort={filters.sort ?? "relevance"}
      historicalStatus={filters.status ?? "All"}
    />
  );
}
