import { describe, it, expect } from "vitest";
import {
  buildMapNavigationUrl,
  detectDevicePlatform,
  formatQuizLocationDisplay,
  getCalendarLocation,
  hasValidQuizLocation,
  normalizeLocationParts,
  resolveNavigationTarget,
} from "../../src/lib/quizLocation";
import { stripMarkdownJsonFence } from "../../src/lib/jsonExtract";

describe("quizLocation helpers", () => {
  it("normalizes location parts by trimming strings and mapping blanks to null", () => {
    expect(
      normalizeLocationParts({
        venueName: "  Turnzaal  ",
        address: "  Opwijksestraat 22, 9280 Lebbeke ",
      })
    ).toEqual({
      venueName: "Turnzaal",
      address: "Opwijksestraat 22, 9280 Lebbeke",
    });

    expect(normalizeLocationParts({ venueName: "   ", address: "" })).toEqual({
      venueName: null,
      address: null,
    });

    expect(normalizeLocationParts({})).toEqual({
      venueName: null,
      address: null,
    });
  });

  it("validates that at least one of venueName or address is non-empty", () => {
    expect(hasValidQuizLocation({ address: "Opwijksestraat 22, 9280 Lebbeke" })).toBe(true);
    expect(hasValidQuizLocation({ venueName: "Bij Peter thuis" })).toBe(true);
    expect(
      hasValidQuizLocation({ venueName: "Turnzaal", address: "Opwijksestraat 22, 9280 Lebbeke" })
    ).toBe(true);
    expect(hasValidQuizLocation({ venueName: "  ", address: "" })).toBe(false);
    expect(hasValidQuizLocation({})).toBe(false);
  });

  it("formats display text across all four venue/address combinations", () => {
    expect(
      formatQuizLocationDisplay({
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
      })
    ).toBe("Turnzaal · Opwijksestraat 22, 9280 Lebbeke");

    expect(
      formatQuizLocationDisplay({
        venueName: null,
        address: "Opwijksestraat 22, 9280 Lebbeke",
      })
    ).toBe("Opwijksestraat 22, 9280 Lebbeke");

    expect(
      formatQuizLocationDisplay({
        venueName: "Bij Peter thuis",
        address: null,
      })
    ).toBe("Bij Peter thuis");

    expect(formatQuizLocationDisplay({ venueName: " ", address: null })).toBe("");
  });

  it("prefers address for calendar location and falls back to venueName", () => {
    expect(
      getCalendarLocation({
        venueName: "Turnzaal",
        address: "Opwijksestraat 22, 9280 Lebbeke",
      })
    ).toBe("Opwijksestraat 22, 9280 Lebbeke");

    expect(
      getCalendarLocation({
        venueName: "Bij Peter thuis",
        address: null,
      })
    ).toBe("Bij Peter thuis");

    expect(getCalendarLocation({})).toBe("");
  });

  it("detects android, ios (including iPadOS Macintosh with touch points), and desktop platforms", () => {
    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
        5
      )
    ).toBe("android");

    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
        5
      )
    ).toBe("ios");

    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
        5
      )
    ).toBe("ios");

    // Modern iPadOS reports Macintosh in UA with maxTouchPoints > 1
    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
        5
      )
    ).toBe("ios");

    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        0
      )
    ).toBe("desktop");

    expect(
      detectDevicePlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        0
      )
    ).toBe("desktop");
  });

  it("builds map navigation URLs and resolves platform targets", () => {
    const addr = "Opwijksestraat 22, 9280 Lebbeke";
    const encoded = encodeURIComponent(addr);

    expect(buildMapNavigationUrl(addr, "geo")).toBe(`geo:0,0?q=${encoded}`);
    expect(buildMapNavigationUrl(addr, "google")).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encoded}`
    );

    expect(resolveNavigationTarget({ address: null, platform: "android" })).toBeNull();
    expect(resolveNavigationTarget({ address: "   ", platform: "desktop" })).toBeNull();

    expect(resolveNavigationTarget({ address: ` ${addr} `, platform: "android" })).toEqual({
      href: `geo:0,0?q=${encoded}`,
      target: "geo",
      opensNewTab: false,
    });

    expect(resolveNavigationTarget({ address: addr, platform: "ios" })).toEqual({
      href: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      target: "google",
      opensNewTab: true,
    });

    expect(resolveNavigationTarget({ address: addr, platform: "desktop" })).toEqual({
      href: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
      target: "google",
      opensNewTab: true,
    });
  });
});

describe("stripMarkdownJsonFence", () => {
  it("strips ```json and ``` fences in linear time", () => {
    expect(stripMarkdownJsonFence('```json\n{"found":true}\n```')).toBe('{"found":true}');
    expect(stripMarkdownJsonFence('```JSON\n{"found":false}\n```')).toBe('{"found":false}');
    expect(stripMarkdownJsonFence('```\n{"ok":1}\n```')).toBe('{"ok":1}');
    expect(stripMarkdownJsonFence('  {"ok":2}  ')).toBe('{"ok":2}');

    const adversarial = "```json\n" + " ".repeat(50000) + '{"ok":true}\n```';
    const start = performance.now();
    expect(stripMarkdownJsonFence(adversarial)).toBe('{"ok":true}');
    expect(performance.now() - start).toBeLessThan(50);
  });
});
