export const isLandingOnlyModeEnabled =
  process.env.NEXT_PUBLIC_LANDING_ONLY_MODE === "true";

export const isBlogEnabled = process.env.NEXT_PUBLIC_ENABLE_BLOG === "true";
export const isOpenSourceEnabled = process.env.NEXT_PUBLIC_ENABLE_OPEN_SOURCE === "true";

/** Filter links to blog, pricing, and open-source sections/routes when disabled. */
export function isMarketingHrefEnabled(href: string): boolean {
  if (href === "/blog" || href.startsWith("/blog/")) return isBlogEnabled;
  if (href === "#pricing" || href === "/#pricing") return false;
  if (href === "#open-source" || href === "/#open-source" || href === "/open-source-video-clipper") {
    return isOpenSourceEnabled;
  }
  return true;
}
