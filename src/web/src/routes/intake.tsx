import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { TeamWorkspace } from "@/team/TeamWorkspace";

export const Route = createFileRoute("/intake")({
  head: () => pageHead("Add judgment", "Score and summarise an imported judgment."),
  component: () => <TeamWorkspace page="intake" />,
});
