import { describe, it, expect } from "vitest";
import { getRequestOrigin } from "@/lib/requestUrl";

describe("Request Origin & URL Resolution", () => {
  const plainScheme = "http";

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
});
