import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useNotebook } from "@/lib/use-notebook";
import {
  findHistoricalJudgments,
  searchTeamJudgments,
  type JudgmentHit,
  type SearchPage,
} from "@/lib/judgment-search";
import { JudgmentResultContent } from "./JudgmentResultContent";

export function JudgmentSearch() {
  const nb = useNotebook();
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(false);
  const [response, setResponse] = useState<{ query: string; page: SearchPage; failed: boolean }>();
  const input = useRef<HTMLInputElement>(null);
  const resultsList = useRef<HTMLUListElement>(null);
  const resultsId = useId();
  const query = value.trim();
  const open = focused && query.length >= 2;
  const current = response?.query === query ? response : undefined;

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const page = await searchTeamJudgments(query, 12, 0, request.signal);
        if (!request.signal.aborted) setResponse({ query, page, failed: false });
      } catch {
        if (!request.signal.aborted)
          setResponse({ query, page: { hits: [], total: 0 }, failed: true });
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [open, query]);

  const local = open ? findHistoricalJudgments(nb.cases, query) : [];
  const results = [...(current?.page.hits ?? []), ...local.slice(0, 6)];
  const hasTeamMatches = Boolean(current?.page.total);
  const hasMatches = hasTeamMatches || local.length > 0;

  function select(result: JudgmentHit) {
    setFocused(false);
    setValue("");
    void navigate({
      to: "/list",
      search: { source: result.team ? "team" : "local", caseId: result.id },
    });
  }

  return (
    <form
      role="search"
      className="header-search relative min-w-0"
      onSubmit={(event) => {
        event.preventDefault();
        if (query.length < 2) return;
        setFocused(false);
        setValue("");
        void navigate({
          to: "/list",
          search: { source: local.length > 0 && !hasTeamMatches ? "local" : "team", q: query },
        });
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          input.current?.focus();
          setFocused(false);
        }
      }}
    >
      <label className="soft-control flex min-w-0 items-center gap-2 rounded-full px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={input}
          type="search"
          aria-label="Search judgments and summaries"
          aria-controls={open ? resultsId : undefined}
          value={value}
          maxLength={160}
          autoComplete="off"
          onFocus={() => setFocused(true)}
          onChange={(event) => {
            setValue(event.target.value);
            setFocused(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && open && results.length) {
              event.preventDefault();
              resultsList.current?.querySelector("button")?.focus();
            }
          }}
          placeholder="Search"
          className="w-full min-w-0 bg-transparent py-1 text-sm focus-visible:outline-none"
        />
      </label>
      {open && (
        <div id={resultsId} className="glass-dialog header-search-results rounded-2xl p-2">
          {results.length > 0 && (
            <ul
              ref={resultsList}
              aria-label="Search results"
              className="mb-1 max-h-72 overflow-auto"
            >
              {results.map((result) => (
                <li key={`${result.team}-${result.id}`}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => select(result)}
                    className="block w-full rounded-xl px-3 py-2.5 text-left text-sm hover:bg-secondary focus-visible:bg-secondary"
                  >
                    <JudgmentResultContent hit={result} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {hasMatches ? (
            <button
              type="submit"
              onMouseDown={(event) => event.preventDefault()}
              className="block w-full rounded-full border px-3 py-2 text-center text-sm font-semibold hover:bg-secondary"
            >
              Show all results
            </button>
          ) : (
            <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
              {!current
                ? "Searching Web dataset…"
                : current.failed
                  ? "Web dataset search is unavailable. No matching judgments in the reference data set."
                  : "No matching judgments."}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
