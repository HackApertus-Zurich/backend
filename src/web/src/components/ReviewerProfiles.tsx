import { useUiLanguage } from "@/lib/ui-language";
import { useState } from "react";
import { Check, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { setUser, useReviewer } from "@/team/api";

const profilesKey = "reviewer-profiles";

function readProfiles(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(profilesKey) ?? "[]");
    return Array.isArray(saved)
      ? saved.filter((name): name is string => typeof name === "string" && Boolean(name.trim()))
      : [];
  } catch {
    return [];
  }
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return [parts[0], ...(parts.length > 1 ? [parts.at(-1)] : [])]
    .map((part) => Array.from(part ?? "")[0] ?? "")
    .join("")
    .toLocaleUpperCase();
}

export function ReviewerProfiles() {
  const { t } = useUiLanguage();
  const reviewer = useReviewer();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState(false);
  const [, setProfilesRevision] = useState(0);
  const profiles = [...new Set([...readProfiles(), reviewer].filter(Boolean))];

  function select(profile: string) {
    try {
      localStorage.setItem(profilesKey, JSON.stringify([...new Set([...profiles, profile])]));
      setUser(profile);
      setOpen(false);
      setName("");
      setError(false);
    } catch {
      setError(true);
    }
  }

  function remove(profile: string) {
    try {
      localStorage.setItem(
        profilesKey,
        JSON.stringify(profiles.filter((name) => name !== profile)),
      );
      if (profile === reviewer) setUser("");
      setProfilesRevision((revision) => revision + 1);
      setError(false);
    } catch {
      setError(true);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="round-command shrink-0 font-semibold"
          aria-label={[t("Reviewer profiles"), reviewer].filter(Boolean).join(": ")}
        >
          {reviewer ? initials(reviewer) : <UserRound aria-hidden="true" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="rounded-xl" aria-label={t("Reviewer profiles")}>
        <h2 className="mb-2 text-sm font-semibold">{t("Reviewer profiles")}</h2>
        {profiles.length > 0 && (
          <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto">
            {profiles.map((profile) => (
              <li key={profile} className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  aria-pressed={profile === reviewer}
                  className="h-auto min-w-0 flex-1 justify-between whitespace-normal text-left"
                  onClick={() => select(profile)}
                >
                  <span className="min-w-0 break-words">{profile}</span>
                  {profile === reviewer && <Check aria-hidden="true" />}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="shrink-0 hover:text-destructive"
                  aria-label={`${t("Remove profile")}: ${profile}`}
                  title={t("Remove profile")}
                  onClick={() => remove(profile)}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const clean = name.trim().replace(/\s+/g, " ");
            if (clean) select(clean);
          }}
        >
          <label htmlFor="new-reviewer-name" className="text-sm">
            Reviewer name
          </label>
          <input
            id="new-reviewer-name"
            className="soft-control min-w-0 rounded-lg px-3 py-2 text-sm"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            maxLength={80}
            required
          />
          <Button type="submit" size="sm" disabled={!name.trim()}>
            Add profile
          </Button>
          {error && <p role="alert">Could not update reviewer profiles in this browser.</p>}
        </form>
      </PopoverContent>
    </Popover>
  );
}
