import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Ui, useUiLanguage } from "@/lib/ui-language";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  LayoutDashboard,
  Layers,
  Ellipsis,
  BookOpen,
  List,
  Plus,
  Settings2,
} from "lucide-react";
import { ReviewerProfiles } from "@/components/ReviewerProfiles";
import { JudgmentSearch } from "@/components/JudgmentSearch";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useNotebook } from "@/lib/use-notebook";
import { apertusLive } from "@/lib/apertus";

import AddRuling from "@/team/views/AddRuling";
import "@/team/styles.css";

import { isJudgmentUrl } from "@/data/historical";

const tabs = [
  { to: "/", name: "Dashboard", icon: LayoutDashboard },
  { to: "/go", name: "On the go", icon: Layers },
  { to: "/list", name: "Triage", icon: List },
  { to: "/study", name: "Summary", icon: BookOpen },
  { to: "/evaluation", name: "Evaluation", icon: ChartNoAxesColumn },
  { to: "/settings", name: "Settings", icon: Settings2 },
] as const;
export function Toolbar() {
  const { language, t } = useUiLanguage();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const nb = useNotebook();
  const navigate = useNavigate();
  const [addOpen, setAddOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [teamIntakeMessage, setTeamIntakeMessage] = useState("");
  const [intakeError, setIntakeError] = useState("");
  return (
    <header className="app-header">
      <Link
        to="/"
        className="app-wordmark relative w-fit self-center pr-6 text-[1.7rem] leading-8 font-bold tracking-tight"
      >
        iudicatum
        <span className="text-accent" aria-hidden="true">
          .
        </span>
        <img
          src="/suva-wordmark.png"
          alt="Suva"
          width={374}
          height={150}
          className="pointer-events-none absolute -right-[4px] -bottom-[18px] w-16 -rotate-12"
          style={{ filter: "url(#suva-wordmark-transparency)" }}
        />
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id="suva-wordmark-transparency" colorInterpolationFilters="sRGB">
            {/* Use the blue channel to recover the orange ink's opacity against white. */}
            <feColorMatrix
              type="matrix"
              values="0 0 0 0 .95  0 0 0 0 .45  0 0 0 0 .15  0 0 -1.18 0 1.18"
            />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </svg>
      </Link>
      <nav aria-label={t("Main navigation")} className="main-nav">
        {tabs.map((tab) => (
          <Button key={tab.to} asChild variant="ghost" className="nav-item">
            <Link
              to={tab.to}
              search={{}}
              activeOptions={{ exact: true, includeSearch: false }}
              activeProps={{ className: "nav-active" }}
            >
              <tab.icon />
              <span>{t(tab.name)}</span>
            </Link>
          </Button>
        ))}
      </nav>
      <nav aria-label={t("Main navigation")} className="mobile-nav">
        {tabs.slice(0, 4).map((tab) => (
          <Link
            key={tab.to}
            to={tab.to}
            search={{}}
            aria-label={t(tab.name)}
            activeOptions={{ exact: true, includeSearch: false }}
            activeProps={{ className: "mobile-nav-active" }}
            className="mobile-nav-item"
          >
            <tab.icon aria-hidden="true" />
            <span>
              {t(tab.to === "/study" && language === "de" ? "Summary (short)" : tab.name)}
            </span>
          </Link>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className={`mobile-nav-item ${pathname === "/settings" || pathname === "/evaluation" ? "mobile-nav-active" : ""}`}
            >
              <Ellipsis aria-hidden="true" />
              <span>{t("More")}</span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end" sideOffset={12} className="mobile-nav-menu">
            {tabs.slice(4).map((tab) => (
              <DropdownMenuItem key={tab.to} asChild>
                <Link to={tab.to} search={{}}>
                  <tab.icon aria-hidden="true" />
                  {t(tab.name)}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </nav>
      <div className="header-actions">
        <JudgmentSearch />
        <div className="header-commands">
          <Button
            onClick={() => {
              setIntakeError("");
              setTeamIntakeMessage("");
              setAddOpen(true);
            }}
            size="icon"
            className="round-command"
            aria-label={t("Add judgment")}
            title="Add judgment"
          >
            <Plus />
          </Button>
          <ReviewerProfiles />
        </div>
      </div>
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="glass-dialog h-[min(37rem,85dvh)] content-start overflow-y-auto rounded-2xl p-6 sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              <Ui>{"Add judgment"}</Ui>
            </DialogTitle>
            <DialogDescription>
              Import and score a Federal Supreme Court judgment. You can also request a German and
              French summary.
            </DialogDescription>
          </DialogHeader>
          <div className="team-workspace team-intake-popup">
            <AddRuling
              embedded
              notify={setTeamIntakeMessage}
              onOpen={(caseId: string) => {
                setAddOpen(false);
                void navigate({ to: "/study", search: { caseId } });
              }}
            />
            {teamIntakeMessage && (
              <p className="mt-2 text-sm" role="status">
                {teamIntakeMessage}
              </p>
            )}
          </div>
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-sm">
              <Ui>{"Save a link to this device"}</Ui>
            </summary>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const candidate = url.trim();
                if (!isJudgmentUrl(candidate)) {
                  setIntakeError("Enter an HTTP or HTTPS judgment URL from bger.ch.");
                  return;
                }
                const normalized = new URL(candidate).href;
                if (
                  nb.cases.some(
                    (c) => c.url && URL.canParse(c.url) && new URL(c.url).href === normalized,
                  )
                ) {
                  setIntakeError("This judgment is already in the library or intake queue.");
                  return;
                }
                const caseId = `NEW-${nb.cases.length + 1}`;
                nb.addCase({
                  id: caseId,
                  title: normalized,
                  url: normalized,
                  status: "awaiting",
                  summaries: { de: [""], fr: [""] },
                  sources: { de: [[]], fr: [[]] },
                });
                setUrl("");
                setAddOpen(false);
                void navigate({ to: "/list", search: { source: "local", caseId } });
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.bger.ch/…"
                aria-label={t("Judgment URL")}
                className="soft-control min-w-0 flex-1 rounded-full px-4 py-2"
              />
              <Button type="submit" className="round-command" size="icon" aria-label={t("Add")}>
                <ArrowUpRight />
              </Button>
            </form>
            {intakeError && (
              <p role="alert" className="text-sm">
                {intakeError}
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              New judgments are awaiting processing.{" "}
              {apertusLive ? "Apertus live" : "Apertus unavailable"} · Saved on this device.
            </p>
          </details>
        </DialogContent>
      </Dialog>
    </header>
  );
}
