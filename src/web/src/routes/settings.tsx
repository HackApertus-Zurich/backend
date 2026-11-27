import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/lib/page-head";
import { TeamWorkspace } from "@/team/TeamWorkspace";

export const Route = createFileRoute("/settings")({
  head: () => pageHead("Settings", "Adjust scoring, prompts and summary style."),
  component: () => <TeamWorkspace page="settings" />,
});
