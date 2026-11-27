import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>): { q?: string } =>
    typeof search["q"] === "string" ? { q: search["q"].trim().slice(0, 160) } : {},
  beforeLoad: ({ search }) => {
    throw redirect({
      to: "/list",
      search: search.q ? { q: search.q } : {},
      replace: true,
    });
  },
});
