"use client";

import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { LogOut, Moon, Plus, Settings2, Sun } from "lucide-react";
import { toast } from "sonner";
import { signOut } from "@/lib/auth-client";
import { resetAnalytics } from "@/lib/posthog";
import { Announcements } from "@/components/announcements";
import { CreateTeamDialog } from "@/components/workspace/create-team-dialog";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export function initials(name?: string | null, email?: string | null) {
  const source = name?.trim() || email || "?";
  return source.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

// One borderless wash for the whole row and its buttons; fades in and out.
const HOVER = "transition-colors duration-200 ease-out hover:bg-foreground/[0.055]";

/**
 * The sidebar footer: who is signed in, What's new, and a menu with team actions,
 * theme, and sign out.
 */
export function AccountMenu({ user, compact }: {
  user: { id: string; name?: string | null; email?: string | null };
  compact: boolean;
}) {
  const t = useTranslations("shell");
  const { resolvedTheme, setTheme } = useTheme();
  const [signingOut, setSigningOut] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const { activeTeamId, teamsAvailable } = useWorkspace(true);
  const isTeam = Boolean(activeTeamId);

  const handleSignOut = async () => {
    setSigningOut(true);
    try { await signOut(); resetAnalytics(); window.location.assign("/sign-in"); }
    catch { toast.error(t("user.signOutError")); setSigningOut(false); }
  };

  const avatar = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-amber-400 text-xs font-semibold text-white">
      {initials(user.name, user.email)}
    </span>
  );

  return (
    <div className={cn("group/account flex items-center gap-0.5 rounded-lg has-[[data-state=open]]:bg-foreground/[0.055]", HOVER, compact && "flex-col")}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={compact ? t("account.menu") : undefined}
            className={cn(
              "flex min-w-0 items-center gap-2.5 rounded-lg p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
              compact ? "justify-center" : "flex-1",
            )}
          >
            {avatar}
            {!compact && (
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-medium">{user.name || t("user.creator")}</span>
                {user.email && <span className="block truncate text-xs text-muted-foreground">{user.email}</span>}
              </span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent side={compact ? "right" : "top"} align="start" sideOffset={6} className="w-64 rounded-xl p-1">
          <div className="flex items-center gap-2.5 px-2 pb-2.5 pt-2">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand to-amber-400 text-[13px] font-semibold text-white">
              {initials(user.name, user.email)}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-semibold">{user.name || t("user.creator")}</p>
              {user.email && <p className="mt-0.5 break-all text-xs text-muted-foreground">{user.email}</p>}
            </div>
          </div>
          <DropdownMenuSeparator />
          {isTeam && (
            <DropdownMenuItem asChild>
              <Link href="/settings/team"><Settings2 />{t("workspace.teamSettings")}</Link>
            </DropdownMenuItem>
          )}
          {teamsAvailable && (
            <DropdownMenuItem onSelect={() => setCreateOpen(true)}>
              <Plus />{t("workspace.createTeam")}
            </DropdownMenuItem>
          )}
          <div className="flex items-center gap-2 px-2 py-1 text-sm">
            {resolvedTheme === "dark" ? <Moon className="size-4 text-muted-foreground" /> : <Sun className="size-4 text-muted-foreground" />}
            <span className="flex-1">{t("account.theme")}</span>
            <div role="group" aria-label={t("account.theme")} className="flex gap-px rounded-md bg-muted p-0.5">
              {(["light", "dark"] as const).map((option) => {
                const Icon = option === "light" ? Sun : Moon;
                const active = (resolvedTheme ?? "light") === option;
                return (
                  <DropdownMenuItem
                    key={option}
                    role="menuitemradio"
                    aria-checked={active}
                    aria-label={t(option === "light" ? "account.themeLight" : "account.themeDark")}
                    onSelect={(event) => { event.preventDefault(); setTheme(option); }}
                    className={cn(
                      "size-6 justify-center rounded-[6px] p-0 transition-colors duration-150",
                      active ? "bg-background text-foreground shadow-xs focus:bg-background [&_svg:not([class*='text-'])]:text-foreground" : "focus:bg-background/60",
                    )}
                  >
                    <Icon className="size-3.5" />
                  </DropdownMenuItem>
                );
              })}
            </div>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={signingOut} onSelect={() => void handleSignOut()}>
            <LogOut />{signingOut ? t("user.signingOut") : t("user.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Announcements
        key={user.id}
        userId={user.id}
        compact
        className={cn(
          "size-9 shrink-0 rounded-md p-0 data-[state=open]:bg-foreground/[0.055] data-[state=open]:text-foreground",
          HOVER,
          !compact && "mr-1",
        )}
      />

      <CreateTeamDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}
