import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

import SettingsPage from "./page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/settings",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({
    data: { user: { id: "user-1", name: "Ada", email: "ada@example.com" } },
    isPending: false,
    refetch: vi.fn(),
  }),
}));

const useSocialAccessMock = vi.fn(() => false);

vi.mock("@/hooks/use-social-access", () => ({
  useSocialAccess: () => useSocialAccessMock(),
}));

vi.mock("@/lib/datafast", () => ({ track: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const preferences = {
  fontFamily: "TikTokSans-Regular",
  fontSize: 24,
  fontColor: "#FFFFFF",
  notifyOnCompletion: true,
  notifyOnPublish: false,
};

function mockFetches() {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/api/preferences")) return Response.json(preferences);
    if (url.includes("/api/fonts")) return Response.json({ fonts: [] });
    return Response.json({});
  }));
}

describe("settings page", () => {
  beforeEach(() => {
    useSocialAccessMock.mockReturnValue(false);
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("hides publish email notifications when social publishing is unavailable", async () => {
    useSocialAccessMock.mockReturnValue(false);
    mockFetches();
    render(<SettingsPage />);

    expect(await screen.findByLabelText(/Completion emails/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Publish emails/)).not.toBeInTheDocument();
  });

  it("toggles and saves publish email notifications when social publishing is enabled", async () => {
    useSocialAccessMock.mockReturnValue(true);
    const request = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/preferences") && init?.method === "PATCH") {
        return Response.json({ ...preferences, notifyOnPublish: true });
      }
      if (url.includes("/api/preferences")) return Response.json(preferences);
      if (url.includes("/api/fonts")) return Response.json({ fonts: [] });
      return Response.json({});
    });
    vi.stubGlobal("fetch", request);

    render(<SettingsPage />);

    const publishSwitch = await screen.findByRole("switch", { name: /Publish emails/ });
    expect(publishSwitch).not.toBeChecked();

    fireEvent.click(publishSwitch);
    expect(publishSwitch).toBeChecked();

    fireEvent.click(await screen.findByRole("button", { name: "Save Preferences" }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith(
        "/api/preferences",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            fontFamily: "TikTokSans-Regular",
            fontSize: 24,
            fontColor: "#FFFFFF",
            notifyOnCompletion: true,
            notifyOnPublish: true,
          }),
        }),
      ),
    );
  });
});
