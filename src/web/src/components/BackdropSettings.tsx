import { useUiLanguage } from "@/lib/ui-language";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { backdrops } from "@/lib/backdrops";
import { useBackdrop } from "@/lib/use-backdrop";

export function BackdropSettings() {
  const { t } = useUiLanguage();
  const { backdrop, choose } = useBackdrop();

  return (
    <section
      id="appearance"
      className="card settings-card"
      aria-labelledby="settings-backdrop-heading"
    >
      <h2 id="settings-backdrop-heading">{t("Platform background")}</h2>
      <div
        className="settings-backdrop-options grid sm:grid-cols-3"
        role="group"
        aria-label={t("Platform background")}
      >
        {backdrops.map((option) => (
          <Button
            key={option.id}
            type="button"
            variant="glass"
            aria-pressed={backdrop.id === option.id}
            onClick={() => choose(option.id)}
            className="backdrop-option h-auto min-w-0 items-start justify-between whitespace-normal rounded-2xl px-4 py-3.5 text-left"
          >
            <span>
              <span className="block font-semibold">{t(option.label)}</span>
              <span className="mt-1 block text-xs font-normal text-muted-foreground">
                {t(option.hint)}
              </span>
            </span>
            {backdrop.id === option.id && <Check aria-hidden="true" className="size-4 shrink-0" />}
          </Button>
        ))}
      </div>
    </section>
  );
}
