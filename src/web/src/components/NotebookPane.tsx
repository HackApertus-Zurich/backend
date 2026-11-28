import { Ui, useUiLanguage } from "@/lib/ui-language";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, Check, Sparkles, Undo2 } from "lucide-react";
import type { CaseRecord, Lang } from "@/data/cases";
import {
  applySuggestion,
  editParagraph,
  markReviewed,
  statusLabel,
  undoSuggestion,
  type CaseState,
  type UndoEntry,
} from "@/lib/notebook";
import { apertusLive, suggestRevision, type Suggestion } from "@/lib/apertus";
import {
  StudySummary,
  StudySummaryTexts,
  TracedSummaryParagraph,
  useSummaryTrace,
  type SummaryLayout,
} from "@/components/StudySummary";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

function AutoText({
  value,
  onChange,
  onFocus,
  label,
  selected,
}: {
  value: string;
  onChange: (v: string) => void;
  onFocus: () => void;
  label: string;
  selected: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      value={value}
      onFocus={onFocus}
      onChange={(e) => onChange(e.target.value)}
      rows={1}
      className={`w-full resize-none overflow-hidden rounded-2xl bg-transparent px-4 py-3 font-sans text-[1rem] leading-7 outline-hidden ${selected ? "soft-control bg-secondary/50" : "hover:bg-secondary/40"}`}
    />
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { v: T; l: string; tooltip?: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const { t } = useUiLanguage();
  return (
    <div role="group" aria-label={t(label)} className="glass inline-flex rounded-full p-1 text-sm">
      {options.map((o) => {
        const button = (
          <Button
            variant="ghost"
            key={o.v}
            aria-pressed={value === o.v}
            onClick={() => onChange(o.v)}
            className={`h-auto rounded-full border border-transparent px-5 py-1.5 font-medium ${value === o.v ? "segment-active" : "hover:bg-secondary/50"}`}
          >
            {t(o.l)}
          </Button>
        );
        return o.tooltip ? (
          <TooltipProvider key={o.v}>
            <Tooltip>
              <TooltipTrigger asChild>{button}</TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-xs">
                {o.tooltip}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          button
        );
      })}
    </div>
  );
}

import type { Passage } from "@/lib/evidence";

export function NotebookPane({
  c,
  cs,
  lang: activeLang,
  setLang,
  layout,
  setLayout,
  update,
  onSource,
  onEvidence,
  relatedContext,
  onTrace,
  children,
}: {
  c: CaseRecord;
  cs: CaseState;
  lang: Lang;
  setLang: (l: Lang) => void;
  layout: SummaryLayout;
  setLayout: (layout: SummaryLayout) => void;
  children?: ReactNode;
  update: (s: CaseState) => void;
  relatedContext?: Partial<Record<Lang, string>> | null;
  onEvidence?: (evidence: Passage[]) => void;
  onTrace?: ((sentence: string, lang: Lang) => string | undefined) | undefined;
  onSource: (id: string) => void;
}) {
  const [selection, setSelection] = useState({ de: 0, fr: 0 });
  const [edits, setEdits] = useState<Record<Lang, Record<number, string>> | null>(null);
  const [instruction, setInstruction] = useState("");
  const [pending, setPending] = useState<{ lang: Lang; index: number; s: Suggestion } | null>(null);
  const [loading, setLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState(false);
  const [undo, setUndo] = useState<UndoEntry | null>(null);
  const [showRef, setShowRef] = useState(false);
  const lang = layout === "both" ? activeLang : layout;
  const sel = selection[lang];
  const draft = cs.drafts[lang];
  const { active, trace } = useSummaryTrace(onTrace);
  const draftTexts = { de: cs.drafts.de.paragraphs, fr: cs.drafts.fr.paragraphs };
  const awaiting = c.status === "awaiting";

  const changeText = (language: Lang, index: number, text: string) => {
    setEdits(
      (current) => current && { ...current, [language]: { ...current[language], [index]: text } },
    );
  };

  const acceptEdits = () => {
    if (!edits) return;
    let updated = cs;
    for (const language of ["de", "fr"] as const) {
      for (const [index, text] of Object.entries(edits[language])) {
        const paragraph = Number(index);
        if (text !== cs.drafts[language].paragraphs[paragraph]) {
          updated = editParagraph(updated, language, paragraph, text);
        }
      }
    }
    if (updated !== cs) {
      update(updated);
      setUndo(null);
    }
    setEdits(null);
  };

  const ask = async () => {
    setLoading(true);
    setSuggestionError(false);
    try {
      setPending({
        lang,
        index: sel,
        s: await suggestRevision(
          c,
          lang,
          edits?.[lang][sel] ?? draft.paragraphs[sel] ?? "",
          instruction,
        ),
      });
    } catch {
      setSuggestionError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <StudySummary
      layout={layout}
      onLayoutChange={(value) => {
        setLayout(value);
        if (value !== "both") setLang(value);
      }}
      onEdit={() => setEdits({ de: {}, fr: {} })}
      editActions={edits ? { accept: acceptEdits, cancel: () => setEdits(null) } : undefined}
    >
      {awaiting && (
        <p className="mt-3 text-sm text-muted-foreground">
          Awaiting processing. You can write a summary manually.
        </p>
      )}
      <StudySummaryTexts
        layout={layout}
        renderText={(textLang) => {
          const textDraft = cs.drafts[textLang];
          return (
            <div className="space-y-2">
              {textDraft.paragraphs.map((p, i) => (
                <div key={i}>
                  {edits ? (
                    <AutoText
                      label={`Summary paragraph ${i + 1}`}
                      value={edits[textLang][i] ?? p}
                      selected={lang === textLang && sel === i}
                      onFocus={() => {
                        setLang(textLang);
                        setSelection((previous) => ({ ...previous, [textLang]: i }));
                      }}
                      onChange={(v) => changeText(textLang, i, v)}
                    />
                  ) : (
                    <TracedSummaryParagraph
                      text={p}
                      lang={textLang}
                      activeSentence={relatedContext ? relatedContext[textLang] : active[textLang]}
                      onTrace={
                        onTrace
                          ? (sentence, language) => trace(sentence, language, draftTexts)
                          : undefined
                      }
                    />
                  )}
                  {(c.sources[textLang][i] ?? []).length > 0 && (
                    <div className="flex gap-1.5 px-3 pt-1.5">
                      {(c.sources[textLang][i] ?? []).map((s) => (
                        <Button
                          variant="glass"
                          key={s}
                          onClick={() => onSource(s)}
                          className="h-auto rounded-full px-2.5 py-0.5 text-xs font-semibold text-accent hover:bg-highlight"
                        >
                          ¶ {s}
                        </Button>
                      ))}
                    </div>
                  )}
                  {textDraft.evidence?.[i]?.length ? (
                    <Button
                      variant="glass"
                      onClick={() => onEvidence?.(textDraft.evidence?.[i] ?? [])}
                    >
                      <Ui>{"Show source passages"}</Ui>
                    </Button>
                  ) : null}
                  {pending && pending.lang === textLang && pending.index === i && (
                    <div
                      className="glass-panel panel-blush mt-3 rounded-3xl p-5"
                      role="region"
                      aria-label="Apertus proposal"
                    >
                      <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-accent">
                        <Ui>{"Apertus suggestion"}</Ui>
                      </p>
                      <p className="mt-2 font-sans leading-7">{pending.s.text}</p>
                      {pending.s.sources.length > 0 && (
                        <div className="mt-3 flex gap-1.5">
                          {pending.s.sources.map((s) => (
                            <Button
                              variant="glass"
                              key={s}
                              onClick={() => onSource(s)}
                              className="h-auto rounded-full px-2.5 py-0.5 text-xs font-semibold text-accent"
                            >
                              ¶ {s}
                            </Button>
                          ))}
                        </div>
                      )}
                      <p data-testid="draft-status" className="mt-3 text-xs text-muted-foreground">
                        {statusLabel(draft)}
                      </p>
                      <div className="mt-4 flex gap-2 text-sm">
                        <Button
                          onClick={() => {
                            if (edits) {
                              changeText(textLang, i, pending.s.text);
                            } else {
                              const result = applySuggestion(cs, textLang, i, pending.s.text);
                              update(result.state);
                              setUndo(result.undo);
                            }
                            setPending(null);
                          }}
                          className="primary-control rounded-full px-4 py-2 font-semibold"
                        >
                          <Ui>{"Apply suggestion"}</Ui>
                        </Button>
                        <Button
                          variant="glass"
                          onClick={() => setPending(null)}
                          className="rounded-full px-4 py-2 hover:bg-secondary"
                        >
                          <Ui>{"Dismiss"}</Ui>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          );
        }}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowRef((value) => !value)}
          aria-pressed={showRef}
        >
          <BookOpen className="size-4" /> <Ui>{"Reference"}</Ui>
        </Button>
      </div>
      {showRef && (
        <StudySummaryTexts
          layout={layout}
          renderText={(textLang) => (
            <div className="space-y-2 text-sm leading-6">
              <p className="font-semibold">
                <Ui>{"Suva reference"}</Ui>
              </p>
              {c.summaries[textLang].map((paragraph, index) => (
                <TracedSummaryParagraph
                  key={index}
                  text={paragraph}
                  lang={textLang}
                  activeSentence={relatedContext ? relatedContext[textLang] : active[textLang]}
                  onTrace={
                    onTrace
                      ? (sentence, language) => trace(sentence, language, c.summaries)
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        />
      )}

      <label className="mt-8 block text-[0.65rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">
        <Ui>{"Notes"}</Ui>
        <textarea
          value={cs.notes}
          onChange={(e) => update({ ...cs, notes: e.target.value })}
          rows={3}
          className="soft-control mt-2 w-full rounded-2xl bg-transparent px-4 py-3 text-sm font-normal normal-case leading-6 tracking-normal text-foreground outline-hidden"
        />
      </label>

      <div className="glass sticky bottom-3 mt-6 flex flex-wrap items-center gap-2 rounded-[1.75rem] p-2.5 text-sm">
        <input
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          aria-label="Instruction for Apertus"
          placeholder={`Optional instruction for ¶${sel + 1}, e.g. “Clarify the condition the court left open”`}
          className="min-w-0 flex-1 rounded-2xl bg-transparent px-2 py-2 outline-hidden"
        />
        <Button
          onClick={() => void ask()}
          disabled={loading || awaiting || !apertusLive}
          className="primary-control inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-semibold disabled:opacity-50"
        >
          <Sparkles className="size-4" /> {loading ? "Thinking…" : "Suggest revision"}
        </Button>
        {(!apertusLive || suggestionError) && (
          <p className="text-xs text-muted-foreground" role="status">
            <Ui>{"Apertus unavailable"}</Ui>
          </p>
        )}
        {!edits && undo && undo.lang === lang && (
          <Button
            variant="glass"
            onClick={() => {
              update(undoSuggestion(cs, undo));
              setUndo(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 hover:bg-secondary"
          >
            <Undo2 className="size-4" /> <Ui>{"Undo"}</Ui>
          </Button>
        )}
        <Button
          variant="glass"
          onClick={() => update(markReviewed(cs, lang))}
          disabled={Boolean(edits) || draft.reviewed}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 disabled:opacity-50"
        >
          <Check className="size-4" /> <Ui>{"Mark reviewed"}</Ui>
        </Button>
      </div>
      {children}
    </StudySummary>
  );
}
