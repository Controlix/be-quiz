import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import pkg from "../../package.json";
import { AppFooter } from "@/components/AppFooter";
import RootLayout, { viewport } from "@/app/layout";
import { getCapabilities } from "@/features/capabilities";
import { getSessionMember } from "@/lib/auth";

vi.mock("@/lib/auth", () => ({
  getSessionMember: vi.fn(),
}));

vi.mock("@/features/capabilities", async () => {
  const actual =
    await vi.importActual<typeof import("@/features/capabilities")>("@/features/capabilities");
  return {
    ...actual,
    getCapabilities: vi.fn(() => ({
      vision: false,
      icalExport: false,
      whatsappShare: false,
      emailRegistration: false,
      sharedGoogleCalendar: false,
      feedback: false,
      addressLookup: false,
    })),
  };
});

describe("AppFooter & RootLayout version display", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders the package.json version in a muted centered footer", () => {
    const html = renderToStaticMarkup(<AppFooter />);
    expect(html).toContain("<footer");
    expect(html).toContain(`v${pkg.version}`);
    expect(html).toMatch(/v\d+\.\d+\.\d+/);
    expect(html).toContain("mt-auto");
    expect(html).not.toContain("border-t");
  });

  it("renders AppFooter inside RootLayout even when getSessionMember rejects (DB-free fallback)", async () => {
    vi.mocked(getSessionMember).mockRejectedValue(new Error("DB unreachable"));

    const element = await RootLayout({ children: <div>Child Content</div> });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Child Content");
    expect(html).toContain("<footer");
    expect(html).toContain(`v${pkg.version}`);
  });

  it("keeps mobile zooming enabled on RootLayout viewport metadata (WCAG 1.4.4)", () => {
    expect(viewport.width).toBe("device-width");
    expect(viewport.initialScale).toBe(1);
    expect(viewport.maximumScale).toBeUndefined();
    expect(viewport.userScalable).not.toBe(false);
  });

  it("omits FeedbackWidget from RootLayout when capabilities.feedback is false", async () => {
    vi.mocked(getSessionMember).mockResolvedValue(null);
    vi.mocked(getCapabilities).mockReturnValueOnce({
      vision: false,
      icalExport: false,
      whatsappShare: false,
      emailRegistration: false,
      sharedGoogleCalendar: false,
      feedback: false,
      addressLookup: false,
    });

    const element = await RootLayout({ children: <div>Child Content</div> });
    const html = renderToStaticMarkup(element);

    expect(html).not.toContain('aria-label="Feedback melden"');
  });

  it("renders FeedbackWidget inside RootLayout when capabilities.feedback is true", async () => {
    vi.mocked(getSessionMember).mockResolvedValue(null);
    vi.mocked(getCapabilities).mockReturnValueOnce({
      vision: false,
      icalExport: false,
      whatsappShare: false,
      emailRegistration: false,
      sharedGoogleCalendar: false,
      feedback: true,
      addressLookup: false,
    });

    const element = await RootLayout({ children: <div>Child Content</div> });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('aria-label="Feedback melden"');
  });
});
