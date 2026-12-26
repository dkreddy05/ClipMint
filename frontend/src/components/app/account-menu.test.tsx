import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryProvider } from "@/components/query-provider";
import { AccountMenu } from "./account-menu";

const USER = vi.hoisted(() => ({ id: "user_example_1", name: "Alex Rivera", email: "alex.rivera@example.com" }));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  signOut: auth.signOut,
  useSession: () => ({ data: { user: USER }, isPending: false }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/list", useRouter: () => ({ push: vi.fn() }) }));

const TEAM_ID = "team_example_1";

let storage: Map<string, string>;

beforeEach(() => {
  storage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { storage.set(key, value); }),
    removeItem: vi.fn((key: string) => { storage.delete(key); }),
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/teams")) {
      return Response.json({
        activeTeamId: TEAM_ID,
        available: true,
        teams: [{ id: TEAM_ID, name: "Northwind Studio", role: "member" }],
      });
    }
    if (url.includes("/api/announcements")) {
      return Response.json({ announcements: [{ id: "a1", title: "Teams", description: "Shared workspace.", action: "Open", href: "/settings/team", publishedAt: "2026-11-20T00:00:00Z" }] });
    }
    return Response.json({});
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.className = "";
});

function renderMenu() {
  return render(
    <QueryProvider>
      <NextThemesProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <TooltipProvider>
          <AccountMenu user={USER} compact={false} />
        </TooltipProvider>
      </NextThemesProvider>
    </QueryProvider>,
  );
}

it("shows the email under the name and keeps What's new beside it", async () => {
  renderMenu();
  expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
  expect(screen.getByText("alex.rivera@example.com")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: /What's new, 1 unread announcement/ })).toBeInTheDocument();
});

it("opens a menu with team actions, theme and sign out", async () => {
  const user = userEvent.setup();
  renderMenu();
  await user.click(screen.getByText("Alex Rivera"));

  expect(await screen.findByRole("menuitem", { name: "Team settings" })).toHaveAttribute("href", "/settings/team");
  expect(screen.getByRole("menuitem", { name: "Create a team" })).toBeInTheDocument();
  expect(screen.getAllByText("alex.rivera@example.com").length).toBeGreaterThanOrEqual(1);

  await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
  await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");

  await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
  expect(auth.signOut).toHaveBeenCalled();
});
