import { Ui, useUiLanguage } from "@/lib/ui-language";
import { Check, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Lang } from "@/data/cases";
import { findParallelSentence, segmentSentences } from "@/lib/evidence";
import { Button } from "@/components/ui/button";

export type SummaryLayout = "both" | Lang;
const layouts = [
  { value: "both", label: "DE | FR" },
  { value: "de", label: "German" },
  { value: "fr", label: "French" },
] as const;
const languages = ["de", "fr"] as const;
const controlFrame = "glass inline-flex items-center rounded-full p-1";

export function StudySummaryHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="study-pane-header">
      <h2 className="pane-caption">
        <Ui>{"Your summary"}</Ui>
      </h2>
      {children}
    </header>
  );
}

export function StudySummary({
  layout,
  onLayoutChange,
  onEdit,
  editActions,
  children,
}: {
  layout: SummaryLayout;
  onLayoutChange: (layout: SummaryLayout) => void;
  onEdit?: (() => void) | undefined;
  editActions?: { accept: () => void; cancel: () => void; disabled?: boolean } | undefined;
  children: ReactNode;
}) {
  const { t } = useUiLanguage();
  return (
    <>
      <StudySummaryHeader>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("Summary language")} className={controlFrame}>
            {layouts.map(({ value, label }) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={layout === value}
                className={layout === value ? "segment-active min-w-16" : "min-w-16"}
                onClick={() => onLayoutChange(value)}
              >
                {t(label)}
              </Button>
            ))}
          </div>
          {editActions ? (
            <div className={`${controlFrame} gap-1`} role="group" aria-label={t("Summary editing")}>
              <Button
                type="button"
                size="icon"
                className="size-8"
                aria-label={t("Save changes")}
                title={t("Save changes")}
                disabled={editActions.disabled}
                onClick={editActions.accept}
              >
                <Check aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon"
                className="size-8"
                variant="outline"
                aria-label={t("Cancel editing")}
                title={t("Cancel editing")}
                disabled={editActions.disabled}
                onClick={editActions.cancel}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : (
            onEdit && (
              <div className={controlFrame}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-w-16"
                  onClick={onEdit}
                >
                  <Ui>{"Edit"}</Ui>
                </Button>
              </div>
            )
          )}
        </div>
      </StudySummaryHeader>
      <div className="mx-auto max-w-[40rem] px-5 pb-6 pt-3 md:px-8">{children}</div>
    </>
  );
}

export function StudySummaryTexts({
  layout,
  renderText,
}: {
  layout: SummaryLayout;
  renderText: (lang: Lang) => ReactNode;
}) {
  return (
    <div className={`study-summary-texts${layout === "both" ? " study-summary-bilingual" : ""}`}>
      {languages
        .filter((lang) => layout === "both" || layout === lang)
        .map((lang) => (
          <section key={lang} className="study-summary-language" lang={lang}>
            <h4 className="mb-2 text-xs font-medium text-muted-foreground">
              <Ui>Text</Ui> {lang.toUpperCase()}
            </h4>
            {renderText(lang)}
          </section>
        ))}
    </div>
  );
}

type TraceSentence = (sentence: string, lang: Lang) => string | undefined;

export function useSummaryTrace(onTrace: TraceSentence | undefined) {
  const [active, setActive] = useState<Partial<Record<Lang, string>>>({});
  const trace = (sentence: string, language: Lang, texts: Record<Lang, string[]>) => {
    const peer = language === "de" ? "fr" : "de";
    const sourceQuote = onTrace?.(sentence, language);
    const parallel = findParallelSentence(sentence, sourceQuote, texts[peer], peer);
    setActive(parallel ? { [language]: sentence, [peer]: parallel } : { [language]: sentence });
  };
  return { active, trace };
}

export function TracedSummaryParagraph({
  text,
  lang,
  onTrace,
  activeSentence,
}: {
  text: string;
  lang: Lang;
  onTrace?: ((sentence: string, lang: Lang) => void) | undefined;
  activeSentence?: string | undefined;
}) {
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-6">
      {onTrace
        ? segmentSentences(text, lang).map(({ segment, index }) => (
            <button
              key={index}
              type="button"
              className="study-summary-sentence"
              aria-pressed={activeSentence?.trim() === segment.trim()}
              onClick={(event) => {
                const selection = window.getSelection();
                if (
                  selection?.anchorNode &&
                  !selection.isCollapsed &&
                  event.currentTarget.closest(".study-pane")?.contains(selection.anchorNode)
                )
                  return;
                onTrace(segment, lang);
              }}
            >
              <span>{segment}</span>
            </button>
          ))
        : text}
    </p>
  );
}
