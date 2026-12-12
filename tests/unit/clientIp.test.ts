import { describe, it, expect } from "vitest";
import { getClientIp, UNIDENTIFIED_IP } from "@/lib/clientIp";

describe("getClientIp", () => {
  it("extracts first non-empty x-forwarded-for hop and normalizes ::ffff: prefix", async () => {
    expect(
      await getClientIp(new Headers({ "x-forwarded-for": " ::ffff:203.0.113.9 , 203.0.113.10 " }))
    ).toBe("203.0.113.9");
    expect(await getClientIp(new Headers({ "x-forwarded-for": " , 203.0.113.10 " }))).toBe(
      "203.0.113.10"
    );
  });

  it("falls back to x-real-ip, cf-connecting-ip, then UNIDENTIFIED_IP outside request scope", async () => {
    expect(await getClientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(await getClientIp(new Headers({ "cf-connecting-ip": "192.0.2.55" }))).toBe("192.0.2.55");
    expect(await getClientIp(new Headers())).toBe(UNIDENTIFIED_IP);
    expect(await getClientIp()).toBe(UNIDENTIFIED_IP);
  });
});
