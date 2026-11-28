import { Ui } from "@/lib/ui-language";
import { Check, Highlighter } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useStudyHighlight } from "@/lib/use-study-highlight";

type Highlight = ReturnType<typeof useStudyHighlight>;

export function HighlightControls({
  highlight,
  available,
}: {
  highlight: Highlight;
  available: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        type="button"
        size="sm"
        variant="glass"
        className="order-last"
        aria-pressed={highlight.enabled}
        disabled={!available}
        onClick={highlight.toggle}
      >
        <Highlighter /> <Ui>{"Highlight"}</Ui>
      </Button>
      {highlight.enabled && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs text-muted-foreground">
            {highlight.selected.length} selected
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!highlight.selected.length || highlight.checking}
            onClick={() => void highlight.check()}
          >
            <Check /> <Ui>{"Check"}</Ui>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!highlight.selected.length}
            onClick={highlight.clear}
          >
            <Ui>{"Clear"}</Ui>
          </Button>
        </div>
      )}
    </div>
  );
}

export function HighlightResults({ highlight }: { highlight: Highlight }) {
  if (!highlight.checking && !highlight.result) return null;
  return (
    <section
      aria-label="Highlight results"
      className="mx-4 mt-4 rounded-2xl border border-border p-4 text-sm"
      role={highlight.result?.error ? "alert" : "status"}
    >
      <h3 className="font-semibold">
        <Ui>{"Highlight check"}</Ui>
      </h3>
      <p className="mt-1 whitespace-pre-line text-muted-foreground">
        {highlight.checking ? <Ui>Apertus is checking the selection…</Ui> : highlight.result?.text}
      </p>
    </section>
  );
}
