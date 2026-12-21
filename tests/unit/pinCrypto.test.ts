import { afterEach, describe, expect, it, vi } from "vitest";
import { hashPin, hashToken, isLegacySha256PinHash, verifyPin } from "@/lib/crypto";

const PROD_PEPPER_A = "prod-pepper-alpha-1234567890";
const PROD_PEPPER_B = "prod-pepper-bravo-0987654321";

describe("pinCrypto (scrypt + PIN_PEPPER)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("hashes 4-digit PINs using salted scrypt$v1$16384$8$1 format with unique salts", async () => {
    const h1 = await hashPin("0123");
    const h2 = await hashPin("0123");

    expect(h1).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h2).toMatch(/^scrypt\$v1\$16384\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
    expect(h1).not.toBe(h2);
  });

  it("rejects non-4-digit PINs in hashPin and returns invalid in verifyPin", async () => {
    await expect(hashPin("123")).rejects.toThrow("PIN moet exact 4 cijfers bevatten");
    await expect(hashPin("abcd")).rejects.toThrow("PIN moet exact 4 cijfers bevatten");

    const validHash = await hashPin("4821");
    expect(await verifyPin("123", validHash)).toEqual({ valid: false, needsRehash: false });
    expect(await verifyPin("abcd", validHash)).toEqual({ valid: false, needsRehash: false });
  });

  it("verifies matching PINs (needsRehash: false) and rejects wrong PINs", async () => {
    const stored = await hashPin("4821");
    expect(await verifyPin("4821", stored)).toEqual({ valid: true, needsRehash: false });
    expect(await verifyPin("0000", stored)).toEqual({ valid: false, needsRehash: false });
  });

  it("verifies legacy 64-hex SHA-256 hashes with needsRehash: true", async () => {
    const legacy = hashToken("0123");
    expect(isLegacySha256PinHash(legacy)).toBe(true);
    expect(isLegacySha256PinHash(null)).toBe(false);
    expect(isLegacySha256PinHash(undefined)).toBe(false);

    expect(await verifyPin("0123", legacy)).toEqual({ valid: true, needsRehash: true });
    expect(await verifyPin("9999", legacy)).toEqual({ valid: false, needsRehash: false });

    const upgraded = await hashPin("0123");
    expect(isLegacySha256PinHash(upgraded)).toBe(false);
  });

  it("flags outdated scrypt cost parameters as needsRehash: true", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("PIN_PEPPER", "");

    const crypto = await import("node:crypto");
    const pepper = "be-quiz-dev-test-pepper-not-for-production";
    const salt = crypto.randomBytes(16);
    const hmac = crypto.createHmac("sha256", pepper).update("7391", "utf8").digest();
    const key = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(hmac, salt, 64, { N: 8192, r: 8, p: 1 }, (err, derived) => {
        if (err) reject(err);
        else resolve(derived);
      });
    });
    const oldCostHash = `scrypt$v1$8192$8$1$${salt.toString("hex")}$${key.toString("hex")}`;

    expect(await verifyPin("7391", oldCostHash)).toEqual({ valid: true, needsRehash: true });
  });

  it("rejects malformed scrypt payloads, non-hex strings of exact length, and >32 MiB parameters without throwing", async () => {
    const nonHexSalt = "g".repeat(32);
    const nonHexKey = "z".repeat(128);
    const validHexSalt = "a".repeat(32);
    const validHexKey = "b".repeat(128);

    expect(await verifyPin("1234", `scrypt$v1$16384$8$1$${nonHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", `scrypt$v1$16384$8$1$${validHexSalt}$${nonHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", `scrypt$v1$32768$16$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    // OpenSSL EVP_PBE_scrypt boundary: 128 * 8 * (32768 + 1 + 2) = 33,557,504 > 32 MiB
    expect(await verifyPin("1234", `scrypt$v1$32768$8$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", `scrypt$v1$16384$16$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", `scrypt$v1$10000$8$1$${validHexSalt}$${validHexKey}`)).toEqual({
      valid: false,
      needsRehash: false,
    });
    expect(await verifyPin("1234", "corrupted-value")).toEqual({
      valid: false,
      needsRehash: false,
    });
  });

  it("fails closed in production when PIN_PEPPER is missing, whitespace, or < 16 chars", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PIN_PEPPER", "");
    await expect(hashPin("1234")).rejects.toThrow("PIN_PEPPER");
    await expect(verifyPin("1234", hashToken("1234"))).rejects.toThrow("PIN_PEPPER");
    await expect(verifyPin("1234", "corrupted")).rejects.toThrow("PIN_PEPPER");

    vi.stubEnv("PIN_PEPPER", "   short-15chars ");
    await expect(hashPin("1234")).rejects.toThrow("PIN_PEPPER");

    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_A);
    const prodHash = await hashPin("1234");
    expect(await verifyPin("1234", prodHash)).toEqual({ valid: true, needsRehash: false });
  });

  it("supports PIN_PEPPER_PREVIOUS rotation and ignores < 16-char previous pepper in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_A);
    const oldHash = await hashPin("5678");

    vi.stubEnv("PIN_PEPPER", PROD_PEPPER_B);
    vi.stubEnv("PIN_PEPPER_PREVIOUS", "");
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: false, needsRehash: false });

    vi.stubEnv("PIN_PEPPER_PREVIOUS", "too-short");
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: false, needsRehash: false });

    vi.stubEnv("PIN_PEPPER_PREVIOUS", PROD_PEPPER_A);
    expect(await verifyPin("5678", oldHash)).toEqual({ valid: true, needsRehash: true });
  });
});
