import { afterEach, describe, it, expect, vi } from "vitest";
import { getRequestOrigin } from "@/lib/requestUrl";

describe("Request Origin & URL Resolution", () => {
  const plainScheme = "http";

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("resolves origin from host header", () => {
    const dummyReq = {
      headers: new Map([["host", "192.0.2.100:3000"]]),
      nextUrl: { origin: `${plainScheme}://localhost:3000` },
    } as any;
    dummyReq.headers.get = (k: string) => (k === "host" ? "192.0.2.100:3000" : null);

    const origin = getRequestOrigin(dummyReq);
    expect(origin).toBe(`${plainScheme}://192.0.2.100:3000`);
  });

  it("prioritizes x-forwarded-host and x-forwarded-proto", () => {
    const dummyReq = {
      headers: {
        get: (k: string) => {
          if (k === "x-forwarded-host") return "kwisvrienden.be";
          if (k === "x-forwarded-proto") return "https";
          if (k === "host") return "localhost:3000";
          return null;
        },
      },
      nextUrl: { origin: `${plainScheme}://localhost:3000` },
    } as any;

    const origin = getRequestOrigin(dummyReq);
    expect(origin).toBe("https://kwisvrienden.be");
  });

  it.each(["127.0.0.1:3100", "localhost:3100", "[::1]:3100"])(
    "returns http in production when x-forwarded-proto is absent for loopback host %s",
    (host) => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("APP_URL", "");

      const dummyReq = {
        headers: {
          get: (k: string) => (k === "host" ? host : null),
        },
        nextUrl: { origin: `${plainScheme}://${host}`, protocol: `${plainScheme}:` },
      } as any;

      expect(getRequestOrigin(dummyReq)).toBe(`${plainScheme}://${host}`);
    }
  );

  it("returns https in production when host is non-loopback and APP_URL is not http", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", "");

    const dummyReq = {
      headers: {
        get: (k: string) => (k === "host" ? "kwisvrienden.be" : null),
      },
      nextUrl: { origin: `${plainScheme}://kwisvrienden.be`, protocol: `${plainScheme}:` },
    } as any;

    expect(getRequestOrigin(dummyReq)).toBe("https://kwisvrienden.be");
  });

  it("returns https in production when x-forwarded-proto is https even on loopback", () => {
    vi.stubEnv("NODE_ENV", "production");

    const dummyReq = {
      headers: {
        get: (k: string) => {
          if (k === "x-forwarded-proto") return "https";
          if (k === "x-forwarded-host") return "kwisvrienden.be";
          if (k === "host") return "127.0.0.1:3100";
          return null;
        },
      },
      nextUrl: { origin: `${plainScheme}://127.0.0.1:3100`, protocol: `${plainScheme}:` },
    } as any;

    expect(getRequestOrigin(dummyReq)).toBe("https://kwisvrienden.be");
  });

  it("returns http in production when x-forwarded-proto is absent and APP_URL uses http", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("APP_URL", `${plainScheme}://192.0.2.50:3100`);

    const dummyReq = {
      headers: {
        get: (k: string) => (k === "host" ? "192.0.2.50:3100" : null),
      },
      nextUrl: { origin: `${plainScheme}://192.0.2.50:3100`, protocol: `${plainScheme}:` },
    } as any;

    expect(getRequestOrigin(dummyReq)).toBe(`${plainScheme}://192.0.2.50:3100`);
  });
});
