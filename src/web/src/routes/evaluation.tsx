import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { TeamWorkspace } from "@/team/TeamWorkspace";

export const Route = createFileRoute("/evaluation")({
  head: () => pageHead("Evaluation", "Review relevance metrics and summary quality."),
  component: () => <TeamWorkspace page="evaluation" />,
});
