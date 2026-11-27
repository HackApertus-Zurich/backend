import { Check, X } from "lucide-react";
import type { ReactNode } from "react";
import type { Lang } from "@/data/cases";
import { Button } from "@/components/ui/button";

export type SummaryLayout = "both" | Lang;
const layouts = [
  { value: "both", label: "DE | FR" },
  { value: "de", label: "German" },
  { value: "fr", label: "French" },
] as const;
const languages = ["de", "fr"] as const;

export function StudySummary({
  layout,
  onLayoutChange,
  status,
  onEdit,
  editActions,
  children,
}: {
  layout: SummaryLayout;
  onLayoutChange: (layout: SummaryLayout) => void;
  status?: ReactNode;
  onEdit?: (() => void) | undefined;
  editActions?: { accept: () => void; cancel: () => void; disabled?: boolean } | undefined;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[40rem] px-5 py-6 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="study-summary-heading">Summary {status}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Summary language"
            className="glass inline-flex rounded-full p-1"
          >
            {layouts.map(({ value, label }) => (
              <Button
                key={value}
                type="button"
                variant="ghost"
                size="sm"
                aria-pressed={layout === value}
                className={layout === value ? "segment-active rounded-full" : "rounded-full"}
                onClick={() => onLayoutChange(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          {editActions ? (
            <div className="flex items-center gap-1.5" role="group" aria-label="Summary editing">
              <Button
                type="button"
                size="icon"
                aria-label="Save changes"
                title="Save changes"
                disabled={editActions.disabled}
                onClick={editActions.accept}
              >
                <Check aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                aria-label="Cancel editing"
                title="Cancel editing"
                disabled={editActions.disabled}
                onClick={editActions.cancel}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : (
            onEdit && (
              <Button type="button" variant="outline" size="sm" onClick={onEdit}>
                Edit
              </Button>
            )
          )}
        </div>
      </div>
      {children}
    </div>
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
              Text {lang.toUpperCase()}
            </h4>
            {renderText(lang)}
          </section>
        ))}
    </div>
  );
}
