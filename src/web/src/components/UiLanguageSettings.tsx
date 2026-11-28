import { Button } from "@/components/ui/button";
import { useUiLanguage, type UiLanguage } from "@/lib/ui-language";

const languages = [
  { value: "en", label: "English" },
  { value: "de", label: "Deutsch" },
  { value: "fr", label: "Français" },
] as const satisfies ReadonlyArray<{ value: UiLanguage; label: string }>;

export function UiLanguageSettings() {
  const { language, setLanguage, t } = useUiLanguage();
  return (
    <section className="card" id="interface-language" aria-labelledby="interface-language-title">
      <h2 id="interface-language-title">{t("Interface language")}</h2>
      <p id="interface-language-help" className="faint mt-2">
        {t(
          "Changes the interface only. Summary languages, translations and existing texts stay unchanged.",
        )}
      </p>
      <div
        role="group"
        className="glass mt-3 inline-flex flex-wrap gap-1 rounded-2xl p-1"
        aria-labelledby="interface-language-title"
        aria-describedby="interface-language-help"
      >
        {languages.map(({ value, label }) => (
          <Button
            key={value}
            type="button"
            variant="ghost"
            size="sm"
            lang={value}
            aria-pressed={language === value}
            className={language === value ? "segment-active" : undefined}
            onClick={() => setLanguage(value)}
          >
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}
