"use client";

import { useQuery } from "@tanstack/react-query";

export interface UserPreferences {
  fontFamily: string;
  fontSize: number;
  fontColor: string;
  notifyOnCompletion: boolean;
  notifyOnPublish: boolean;
}

export const settingsKeys = {
  preferences: (userId: string) => ["settings", "preferences", userId] as const,
};

/**
 * The saved caption and email defaults; null when the server would not say (the form then
 * starts from the stock defaults, as before). A network failure throws.
 */
async function fetchPreferences(): Promise<UserPreferences | null> {
  const response = await fetch("/api/preferences");
  return response.ok ? ((await response.json()) as UserPreferences) : null;
}

/**
 * Read once per visit: the page seeds its editable form from this, so it is not refetched
 * under someone's edits (staleTime), and is not kept between visits (gcTime) because the
 * create screen saves preferences too.
 */
export function usePreferences(userId: string | undefined) {
  return useQuery({
    queryKey: settingsKeys.preferences(userId ?? ""),
    queryFn: fetchPreferences,
    enabled: Boolean(userId),
    staleTime: Infinity,
    gcTime: 0,
  });
}
