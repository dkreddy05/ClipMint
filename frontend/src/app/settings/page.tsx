"use client";

import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { DeleteAccountSection } from "@/components/delete-account-section";
import { EmailChangeSection } from "@/components/email-change-section";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useSession } from "@/lib/auth-client";
import { useSocialAccess } from "@/hooks/use-social-access";
import { useWorkspace } from "@/hooks/use-workspace";
import { LanguageSwitcher } from "@/components/language-switcher";
import { HomeScreenSettings } from "@/components/agent/home-screen-settings";
import { createOptionKeys, fetchFonts } from "@/lib/queries/create-options";
import {
  settingsKeys,
  usePreferences,
  type UserPreferences,
} from "@/lib/queries/settings-preferences";
import { track } from "@/lib/datafast";
import Link from "next/link";
import { AlertCircle, Bot, Check, ChevronRight, Info, Languages, Loader2, Mail, Share2, Type, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { DEFAULT_SITE_URL, ORIGINAL_REPOSITORY_URL } from "@/lib/site";
import { FontSelectOption, type FontOption } from "@/components/font-select-option";

const NO_FONTS: FontOption[] = [];

function preferencesSnapshot(preferences: UserPreferences) {
  return JSON.stringify([
    preferences.fontFamily,
    preferences.fontSize,
    preferences.fontColor,
    preferences.notifyOnCompletion ?? true,
    preferences.notifyOnPublish ?? false,
  ]);
}

/** Make every font the server offers drawable by name in the font picker. */
function injectFontFaces(fonts: FontOption[]) {
  const fontFaceStyles = fonts.map((font) => {
    return `
      @font-face {
        font-family: '${font.name}';
        src: url('/api/fonts/${font.name}') format('truetype');
        font-weight: normal;
        font-style: normal;
      }
    `;
  }).join('\n');

  const styleElement = document.createElement('style');
  styleElement.id = 'custom-fonts';
  styleElement.innerHTML = fontFaceStyles;

  // Remove existing custom fonts style if present
  document.getElementById('custom-fonts')?.remove();
  document.head.appendChild(styleElement);
}

export default function SettingsPage() {
  const [fontFamily, setFontFamily] = useState("TikTokSans-Regular");
  const [fontSize, setFontSize] = useState(24);
  const [fontColor, setFontColor] = useState("#FFFFFF");
  const [completionEmails, setCompletionEmails] = useState(true);
  const [publishEmails, setPublishEmails] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  // The preferences answer the form was filled from; it is filled once, never over edits.
  const [seeded, setSeeded] = useState(false);
  const { data: session, isPending, refetch: refetchSession } = useSession();
  const userId = session?.user?.id;
  const queryClient = useQueryClient();
  const fontsQuery = useQuery({ queryKey: createOptionKeys.fonts, queryFn: fetchFonts });
  const availableFonts = fontsQuery.data ?? NO_FONTS;
  const preferencesQuery = usePreferences(userId);
  const isFetching = preferencesQuery.isPending;
  if (preferencesQuery.data && !seeded) {
    const data = preferencesQuery.data;
    setSeeded(true);
    setFontFamily(data.fontFamily);
    setFontSize(data.fontSize);
    setFontColor(data.fontColor);
    setCompletionEmails(data.notifyOnCompletion ?? true);
    setPublishEmails(data.notifyOnPublish ?? false);
    setSavedSnapshot(preferencesSnapshot(data));
  }
  const socialAccess = useSocialAccess(Boolean(session?.user));
  const { teams, teamsAvailable } = useWorkspace(Boolean(session?.user));
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const tLang = useTranslations("language");

  // Load available fonts from backend and inject them into the page
  useEffect(() => {
    if (fontsQuery.data) injectFontFaces(fontsQuery.data);
  }, [fontsQuery.data]);

  const savePreferences = useMutation({
    mutationFn: async (preferences: UserPreferences) => {
      const response = await fetch('/api/preferences', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(preferences),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || t("save.failed"));
      }
      return preferences;
    },
    onMutate: () => {
      setError(null);
      setSuccess(false);
    },
    onSuccess: (saved) => {
      track("preferences_saved");
      queryClient.setQueryData(settingsKeys.preferences(userId ?? ""), saved);
      setSavedSnapshot(preferencesSnapshot(saved));
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    },
    onError: (error) => {
      console.error('Error saving preferences:', error);
      setError(error instanceof Error ? error.message : t("save.failed"));
    },
  });
  const isLoading = savePreferences.isPending;

  const handleSavePreferences = () => {
    savePreferences.mutate({
      fontFamily,
      fontSize,
      fontColor,
      notifyOnCompletion: completionEmails,
      notifyOnPublish: publishEmails,
    });
  };

  if (isPending || (session?.user && isFetching)) {
    return (
      <div role="status" aria-label={common("loading")} className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-8 md:py-10">
        <Skeleton className="h-9 w-40" />
        {[0, 1, 2].map((key) => <Skeleton key={key} className="h-40 w-full rounded-2xl" />)}
      </div>
    );
  }

  if (!session?.user) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="font-display text-3xl font-bold tracking-tight">{t("signInRequired.title")}</h1>
        <p className="mb-8 mt-3 text-muted-foreground">{t("signInRequired.body")}</p>
        <Link href="/sign-in">
          <Button size="lg">{t("signInRequired.action")}</Button>
        </Link>
      </div>
    );
  }

  const dirty = savedSnapshot !== null && savedSnapshot !== JSON.stringify([fontFamily, fontSize, fontColor, completionEmails, publishEmails]);
  // The save bar only appears once there's something to save (and briefly to confirm it).
  const showSaveBar = dirty || isLoading || success;

  return (
    <main className={cn("mx-auto w-full max-w-3xl px-4 pt-8 sm:px-8 md:pt-10", showSaveBar ? "pb-32" : "pb-16")}>
      <h1 className="font-display text-3xl font-bold tracking-tight">{t("title")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("intro")}</p>

      <div className="mt-8 space-y-6">
        <Section icon={<Languages className="size-4" />} title={tLang("label")} description={t("languageDescription")}>
          <LanguageSwitcher />
        </Section>

        <HomeScreenSettings Section={Section} />

        <EmailChangeSection
          email={session.user.email}
          emailVerified={session.user.emailVerified}
          onChanged={() => void refetchSession()}
        />

        <Section tour="settings-captions" icon={<Type className="size-4" />} title={t("captions.title")} description={t("captions.description")}>
          <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_150px]">
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="caption-default-font" className="text-sm">{t("captions.font")}</Label>
                <Select value={fontFamily} onValueChange={setFontFamily} disabled={isLoading}>
                  <SelectTrigger id="caption-default-font" className="w-full"><SelectValue placeholder={t("captions.selectFont")} /></SelectTrigger>
                  <SelectContent>
                    {availableFonts.map((font) => (
                      <FontSelectOption key={font.name} font={font} />
                    ))}
                    {availableFonts.length === 0 && <FontSelectOption font={{ name: "TikTokSans-Regular", display_name: "TikTok Sans Regular", scope: "system" }} />}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm">{t("captions.size")}</Label>
                  <span className="text-xs tabular-nums text-muted-foreground">{fontSize}px</span>
                </div>
                <Slider value={[fontSize]} onValueChange={(value) => setFontSize(value[0])} max={48} min={12} step={2} disabled={isLoading} aria-label={t("captions.fontSize")} />
              </div>

              <div className="space-y-2">
                <Label className="text-sm">{t("captions.color")}</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {["#FFFFFF", "#000000", "#FFD700", "#FF6B6B", "#4ECDC4", "#45B7D1"].map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setFontColor(color)}
                      disabled={isLoading}
                      title={color}
                      aria-label={t("captions.captionColor", { color })}
                      className={cn("size-8 rounded-full border-2 transition-transform hover:scale-110 disabled:cursor-not-allowed", fontColor.toUpperCase() === color ? "border-foreground" : "border-border")}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                  <label className="relative size-8 cursor-pointer overflow-hidden rounded-full border-2 border-dashed border-border" title={t("captions.customColor")}>
                    <input type="color" value={fontColor} onChange={(e) => setFontColor(e.target.value)} disabled={isLoading} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("captions.customCaptionColor")} />
                    <span className="absolute inset-1 rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]" />
                  </label>
                  <Input
                    type="text"
                    value={fontColor}
                    onChange={(e) => setFontColor(e.target.value)}
                    disabled={isLoading}
                    placeholder="#FFFFFF"
                    aria-label={t("captions.captionColorHex")}
                    className="ml-1 h-8 w-24 font-mono text-xs"
                    pattern="^#[0-9A-Fa-f]{6}$"
                  />
                </div>
              </div>
            </div>

            <div className="relative mx-auto aspect-[9/16] w-full max-w-[150px] overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_30%,oklch(0.5_0.05_50),oklch(0.2_0.01_50))]" aria-label={t("captions.preview")}>
              <p
                className="absolute inset-x-2 top-[70%] text-center font-bold leading-snug"
                style={{
                  color: fontColor,
                  fontFamily: `'${fontFamily}', system-ui, sans-serif`,
                  fontSize: `${Math.max(Math.min(fontSize * 0.5, 18), 9)}px`,
                  textShadow: "0 2px 6px rgba(0,0,0,0.8), 0 0 2px rgba(0,0,0,0.9)",
                }}
              >
                {t("captions.sample")}
              </p>
            </div>
          </div>
        </Section>

        <Section icon={<Mail className="size-4" />} title={t("notifications.title")} description={t("notifications.description")}>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="completion-emails" className="flex-col items-start gap-0.5">
                <span className="text-sm font-medium">{t("notifications.emails")}</span>
                <span className="text-xs font-normal text-muted-foreground">{t("notifications.emailsHint")}</span>
              </Label>
              <Switch id="completion-emails" checked={completionEmails} onCheckedChange={setCompletionEmails} disabled={isLoading} />
            </div>
            {socialAccess === true && (
              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <Label htmlFor="publish-emails" className="flex-col items-start gap-0.5">
                  <span className="text-sm font-medium">{t("notifications.publishEmails")}</span>
                  <span className="text-xs font-normal text-muted-foreground">{t("notifications.publishEmailsHint")}</span>
                </Label>
                <Switch id="publish-emails" checked={publishEmails} onCheckedChange={setPublishEmails} disabled={isLoading} />
              </div>
            )}
          </div>
        </Section>

        {(teamsAvailable || teams.length > 0) && <Link href="/settings/team" className="group flex items-center gap-4 rounded-2xl border bg-background p-5 transition-colors hover:border-foreground/25">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted"><Users className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{t("links.teamTitle")}</span>
            <span className="block text-xs text-muted-foreground">{t("links.teamDescription")}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>}

        <Link href="/settings/api-keys" className="group flex items-center gap-4 rounded-2xl border bg-background p-5 transition-colors hover:border-foreground/25">
          <span className="flex size-9 items-center justify-center rounded-lg bg-muted"><Bot className="size-4" /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{t("links.agentsTitle")}</span>
            <span className="block text-xs text-muted-foreground">{t("links.agentsDescription")}</span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </Link>

        {socialAccess === true && (
          <Link href="/settings/social" className="group flex items-center gap-4 rounded-2xl border bg-background p-5 transition-colors hover:border-foreground/25">
            <span className="flex size-9 items-center justify-center rounded-lg bg-muted"><Share2 className="size-4" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{t("links.socialTitle")}</span>
              <span className="block text-xs text-muted-foreground">{t("links.socialDescription")}</span>
            </span>
            <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}

        <Section icon={<Info className="size-4" />} title={t("about.title")} description={t("about.credit")}>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <a className="underline underline-offset-4" href={ORIGINAL_REPOSITORY_URL}>{t("about.repository")}</a>
            <a className="underline underline-offset-4" href={DEFAULT_SITE_URL}>clipmint.com</a>
          </div>
        </Section>

        <DeleteAccountSection email={session.user.email} />

        {error && (
          <Alert className="border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40">
            <AlertCircle className="h-4 w-4 text-red-500" />
            <AlertDescription className="text-sm text-red-700 dark:text-red-300">
              {error}
            </AlertDescription>
          </Alert>
        )}
      </div>

      {showSaveBar && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 pb-4 pointer-events-none md:bottom-0 md:pb-6 md:pl-64">
          <div className="pointer-events-auto flex w-full max-w-3xl animate-in fade-in slide-in-from-bottom-4 duration-200 items-center justify-between gap-4 rounded-2xl border bg-background/95 px-4 py-3 shadow-lg backdrop-blur max-md:mr-14">
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
              {success ? <><Check className="size-4 text-emerald-600" />{t("save.saved")}</>
                : <><span className="size-2 rounded-full bg-brand" />{t("save.unsaved")}</>}
            </p>
            <Button onClick={handleSavePreferences} disabled={isLoading}>
              {isLoading ? <><Loader2 className="size-4 animate-spin" />{t("save.saving")}</> : t("save.button")}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}

function Section({ id, tour, icon, title, description, children }: { id?: string; /** `data-tour` target for the welcome tour. */ tour?: string; icon: React.ReactNode; title: string; description: string; children: React.ReactNode }) {
  return (
    <section id={id} data-tour={tour} className="scroll-mt-6 rounded-2xl border bg-background">
      <div className="flex items-start gap-3 border-b px-5 py-4">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">{icon}</span>
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}
