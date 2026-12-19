import { describe, it, expect, vi, afterEach } from "vitest";
import * as auth from "@/lib/auth";
import { isGuestRole, canMutateRole, READ_ONLY_GUEST_ERROR } from "@/lib/auth";
import { requireWriteMemberSession } from "@/lib/writeSession";

describe("auth guest role helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("identifies GUEST role and blocks mutation capability", () => {
    expect(isGuestRole("GUEST")).toBe(true);
    expect(isGuestRole("USER")).toBe(false);
    expect(isGuestRole("ADMIN")).toBe(false);

    expect(canMutateRole("GUEST")).toBe(false);
    expect(canMutateRole("USER")).toBe(true);
    expect(canMutateRole("ADMIN")).toBe(true);
  });

  it("returns unauthenticated error when session is missing", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(null);
    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: false,
      error: "Niet ingelogd",
    });
    await expect(requireWriteMemberSession("Niet ingelogd.")).resolves.toEqual({
      ok: false,
      error: "Niet ingelogd.",
    });
  });

  it("rejects GUEST session with READ_ONLY_GUEST_ERROR", async () => {
    vi.spyOn(auth, "getSessionMember").mockResolvedValue({
      id: "guest-1",
      name: "Gast",
      role: "GUEST",
    } as never);

    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: false,
      error: READ_ONLY_GUEST_ERROR,
    });
  });

  it("allows USER and ADMIN sessions", async () => {
    const member = { id: "user-1", name: "Sarah", role: "USER" } as never;
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(member);

    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: true,
      member,
    });

    const admin = { id: "admin-1", name: "Marc", role: "ADMIN" } as never;
    vi.spyOn(auth, "getSessionMember").mockResolvedValue(admin);

    await expect(requireWriteMemberSession()).resolves.toEqual({
      ok: true,
      member: admin,
    });
  });
});
