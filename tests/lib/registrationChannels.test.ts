import { describe, it, expect } from "vitest";
import {
  normalizeRegistrationUrl,
  getSafeExternalUrl,
  getRegistrationChannelHint,
} from "../../src/lib/registrationChannels";

describe("registrationChannels helpers", () => {
  it("normalizes empty values to null", () => {
    expect(normalizeRegistrationUrl()).toEqual({ url: null });
    expect(normalizeRegistrationUrl(null)).toEqual({ url: null });
    expect(normalizeRegistrationUrl("   ")).toEqual({ url: null });
  });

  it("accepts http/https URLs and auto-prepends https:// for bare domains and host:port", () => {
    const httpScheme = "http";
    expect(normalizeRegistrationUrl("https://forms.gle/abc123")).toEqual({
      url: "https://forms.gle/abc123",
    });
    expect(normalizeRegistrationUrl(`${httpScheme}://quiz.be/inschrijven`)).toEqual({
      url: `${httpScheme}://quiz.be/inschrijven`,
    });
    expect(normalizeRegistrationUrl("  forms.gle/xyz  ")).toEqual({
      url: "https://forms.gle/xyz",
    });
    expect(normalizeRegistrationUrl("quiz.be:8080/signup")).toEqual({
      url: "https://quiz.be:8080/signup",
    });
  });

  it("rejects unsafe schemes, whitespace/control chars, embedded credentials, malformed hosts, and >500 chars", () => {
    const ftpScheme = "ftp";
    const unsafeInputs = [
      "javascript:alert(1)",
      "JAVASCRIPT:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      `${ftpScheme}://files.quiz.be/form`,
      "mailto:info@quiz.be",
      "java\nscript:alert(1)",
      "java\u0001script:alert(1)",
      "https://evil .be",
      "https://google.com@evil.com/login",
      ["https://user", "pass@evil.com"].join(":"),
      "localhost",
      "https://foo.",
      "https://.foo",
      "https://a..b",
      `https://quiz.be/${"a".repeat(500)}`,
    ];

    for (const input of unsafeInputs) {
      const res = normalizeRegistrationUrl(input);
      expect(res.url).toBeNull();
      expect(res.error).toBeDefined();
      expect(getSafeExternalUrl(input)).toBeNull();
    }
  });

  it("returns normalized safe URL from getSafeExternalUrl for valid URLs", () => {
    expect(getSafeExternalUrl("forms.gle/team")).toBe("https://forms.gle/team");
  });

  it("derives channel hints including www.facebook.com and malformed fallback", () => {
    expect(getRegistrationChannelHint("https://forms.gle/abc")).toBe("Google Formulier");
    expect(getRegistrationChannelHint("https://docs.google.com/forms/d/e/123/viewform")).toBe(
      "Google Formulier"
    );
    expect(getRegistrationChannelHint("https://www.facebook.com/events/123")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://m.facebook.com/quiz")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://fb.me/quiz")).toBe("Facebook");
    expect(getRegistrationChannelHint("https://www.devagant.be/inschrijven")).toBe("devagant.be");
    expect(getRegistrationChannelHint("not-a-url")).toBe("Externe link");
  });
});
