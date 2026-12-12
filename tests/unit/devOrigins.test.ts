import { describe, it, expect } from "vitest";
import { parseAllowedDevOrigins } from "@/lib/devOrigins";

describe("parseAllowedDevOrigins", () => {
  it("returns default local origins when envValue is undefined", () => {
    expect(parseAllowedDevOrigins()).toEqual(["tinyx.local", "*.local", "localhost"]);
  });

  it("appends a single configured custom origin", () => {
    expect(parseAllowedDevOrigins("198.51.100.248")).toEqual([
      "tinyx.local",
      "*.local",
      "localhost",
      "198.51.100.248",
    ]);
  });

  it("trims, splits, and deduplicates comma-separated custom origins against defaults", () => {
    expect(parseAllowedDevOrigins(" 203.0.113.5 , localhost , 203.0.113.5 ")).toEqual([
      "tinyx.local",
      "*.local",
      "localhost",
      "203.0.113.5",
    ]);
  });
});
