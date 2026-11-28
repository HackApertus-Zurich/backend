import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/data/cases";
import { api } from "@/team/api";
import { matches, segmentSentences, type Passage } from "@/lib/evidence";

type Context = Partial<Record<Lang, string>>;
export function useStudyHighlight({
  caseId,
  dataset = "web",
  texts,
  layout,
  sourceLanguage,
  showSource,
  showSummary,
  message,
}: {
  caseId: string;
  dataset?: "reference" | "web";
  texts: Record<Lang, string[]>;
  layout: Lang | "both";
  sourceLanguage: string;
  showSource: () => void;
  showSummary: () => void;
  message: (text: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [selected, setSelected] = useState<Passage[]>([]);
  const [context, setContext] = useState<Context | null>(null);
  const [result, setResult] = useState<{ text: string; error?: true } | null>(null);
  const [checking, setChecking] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    if (!context) return;
    document
      .querySelector(
        '.study-pane[aria-label="Notebook"] .study-summary-sentence[aria-pressed="true"]',
      )
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [context]);
  const languages: Lang[] = layout === "both" ? ["de", "fr"] : [layout];
  const find = (text: string, language: Lang) =>
    matches(text, texts[language], sourceLanguage !== language, language)[0]?.quote;

  const clear = () => {
    setSelected([]);
    revision.current++;
    setResult(null);
    setChecking(false);
  };
  const toggle = () => {
    clear();
    setContext(null);
    setEnabled(!enabled);
    if (!enabled) showSource();
    message(enabled ? "" : "Select sentences in the judgment, then choose Check.");
  };

  const capture = (container: HTMLElement, point?: { x: number; y: number }) => {
    const selection = window.getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    if (range && !range.collapsed) {
      if (
        !enabled ||
        !container.contains(range.startContainer) ||
        !container.contains(range.endContainer)
      )
        return;
      const excerpts = Array.from(
        container.querySelectorAll<HTMLElement>("[data-study-source]"),
      ).flatMap((part) => {
        if (!range.intersectsNode(part)) return [];
        const text = part.textContent ?? "";
        const start = part.contains(range.startContainer)
          ? textOffset(part, range.startContainer, range.startOffset)
          : 0;
        const end = part.contains(range.endContainer)
          ? textOffset(part, range.endContainer, range.endOffset)
          : text.length;
        const index = Number(part.dataset["studySource"]);
        return segmentSentences(text, sourceLanguage).flatMap(({ segment, index: offset }) =>
          offset < end && offset + segment.length > start && segment.trim()
            ? [{ index, quote: segment.trimEnd(), offset }]
            : [],
        );
      });
      if (!excerpts.length) return;
      revision.current++;
      setResult(null);
      setChecking(false);
      setSelected((current) => {
        const known = new Set(current.map(({ index, offset }) => `${index}:${offset}`));
        return [
          ...current,
          ...excerpts.filter(({ index, offset }) => !known.has(`${index}:${offset}`)),
        ];
      });
      selection?.removeAllRanges();
      return;
    }
    if (!point || enabled) return;
    const caret = document.caretRangeFromPoint?.(point.x, point.y) ?? range;
    const node = caret?.startContainer;
    const part = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(
      "[data-study-source]",
    );
    if (!part || !caret || !container.contains(part)) return;
    const offset = textOffset(part, caret.startContainer, caret.startOffset);
    const sentence = segmentSentences(part.textContent ?? "", sourceLanguage).find(
      (item) => offset < item.index + item.segment.length,
    )?.segment;
    if (sentence) traceSource(sentence);
  };

  const traceSource = (sentence: string) => {
    if (enabled) return;
    const related: Context = {};
    for (const language of languages) {
      const match = find(sentence, language);
      if (match) related[language] = match;
    }
    setContext(related);
    showSummary();
    message(
      Object.keys(related).length
        ? "Possible related wording highlighted in the summary."
        : "No related wording found in the summary.",
    );
  };

  const check = async () => {
    if (!selected.length || checking) return;
    const current = ++revision.current;
    setResult(null);
    setChecking(true);
    showSummary();
    message("");
    try {
      const response: { verdict: string } = await api.post("/api/summary/highlight-check", {
        case_id: caseId,
        dataset,
        excerpts: selected.map(({ quote }) => quote),
        summaries: Object.fromEntries(
          languages.map((language) => [language, texts[language].join("\n\n")]),
        ),
      });
      if (revision.current === current) setResult({ text: response.verdict });
    } catch (error) {
      if (revision.current === current) {
        setResult({
          text: error instanceof Error ? error.message : "Apertus could not complete the check.",
          error: true,
        });
      }
    } finally {
      if (revision.current === current) setChecking(false);
    }
  };

  return {
    enabled,
    selected,
    context,
    result,
    checking,
    toggle,
    clear,
    capture,
    check,
    traceSource,
    clearContext: () => setContext(null),
  };
}

function textOffset(part: HTMLElement, node: Node, offset: number) {
  const prefix = document.createRange();
  prefix.selectNodeContents(part);
  prefix.setEnd(node, offset);
  return prefix.toString().length;
}
