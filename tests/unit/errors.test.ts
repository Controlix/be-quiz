import { describe, it, expect } from "vitest";
import { getErrorCode, getErrorMessage } from "@/lib/errors";

describe("errors helpers", () => {
  it("extracts Error instance messages and falls back when empty or non-error", () => {
    expect(getErrorMessage(new Error("Boom"))).toBe("Boom");
    expect(getErrorMessage(new Error(""), "Fallback")).toBe("Fallback");
    expect(getErrorMessage({ message: "Object error" })).toBe("Object error");
    expect(getErrorMessage({ message: 123 }, "Fallback")).toBe("Fallback");
    expect(getErrorMessage("raw string", "Fallback")).toBe("Fallback");
    expect(getErrorMessage(null)).toBe("Er is een fout opgetreden.");
  });

  it("extracts string error codes safely from unknown values", () => {
    expect(getErrorCode({ code: "ENOENT" })).toBe("ENOENT");
    expect(getErrorCode({ code: 404 })).toBeUndefined();
    expect(getErrorCode(new Error("No code"))).toBeUndefined();
    expect(getErrorCode(null)).toBeUndefined();
  });
});
