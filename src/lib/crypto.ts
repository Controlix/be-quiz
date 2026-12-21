import crypto from "node:crypto";

const PIN_PATTERN = /^\d{4}$/;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/i;
const DECIMAL_INT_PATTERN = /^\d+$/;
const SCRYPT_SALT_HEX_PATTERN = /^[0-9a-f]{32,}$/i;
const SCRYPT_KEY_HEX_PATTERN = /^[0-9a-f]{128}$/i;

const MIN_PRODUCTION_PEPPER_LENGTH = 16;
const MAX_SCRYPT_MEMORY_BYTES = 32 * 1024 * 1024;
const DEV_TEST_PIN_PEPPER = "be-quiz-dev-test-pepper-not-for-production";

const PIN_SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
  keyLen: 64,
  saltBytes: 16,
} as const;

interface ParsedScryptHash {
  N: number;
  r: number;
  p: number;
  salt: Buffer;
  key: Buffer;
}

function resolvePinPeppers(): { current: string; previous: string } {
  const isProduction = process.env.NODE_ENV === "production";
  const currentRaw = process.env.PIN_PEPPER?.trim() ?? "";
  const previousRaw = process.env.PIN_PEPPER_PREVIOUS?.trim() ?? "";

  if (isProduction) {
    if (currentRaw.length < MIN_PRODUCTION_PEPPER_LENGTH) {
      throw new Error(
        "Serverconfiguratiefout: PIN_PEPPER ontbreekt of is te kort (minimaal 16 tekens)."
      );
    }
    const previous = previousRaw.length >= MIN_PRODUCTION_PEPPER_LENGTH ? previousRaw : "";
    return { current: currentRaw, previous };
  }

  return {
    current: currentRaw.length > 0 ? currentRaw : DEV_TEST_PIN_PEPPER,
    previous: previousRaw,
  };
}

function deriveScryptKey(
  pin: string,
  pepper: string,
  salt: Buffer,
  params: { N: number; r: number; p: number; keyLen: number }
): Promise<Buffer> {
  const pepperedInput = crypto.createHmac("sha256", pepper).update(pin, "utf8").digest();
  return new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      pepperedInput,
      salt,
      params.keyLen,
      { N: params.N, r: params.r, p: params.p },
      (err, derivedKey) => {
        if (err) {
          reject(err);
        } else {
          resolve(derivedKey);
        }
      }
    );
  });
}

function parseScryptHash(storedHash: string): ParsedScryptHash | null {
  const parts = storedHash.split("$");
  if (parts.length !== 7) {
    return null;
  }

  const [prefix, version, nStr, rStr, pStr, saltHex, keyHex] = parts;
  if (prefix !== "scrypt" || version !== "v1") {
    return null;
  }
  if (
    !DECIMAL_INT_PATTERN.test(nStr) ||
    !DECIMAL_INT_PATTERN.test(rStr) ||
    !DECIMAL_INT_PATTERN.test(pStr)
  ) {
    return null;
  }

  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);

  if (!Number.isInteger(N) || N < 1024 || N > 32768 || (N & (N - 1)) !== 0) {
    return null;
  }
  if (!Number.isInteger(r) || r < 1 || r > 32) {
    return null;
  }
  if (!Number.isInteger(p) || p < 1 || p > 16) {
    return null;
  }
  if (128 * r * (N + p + 2) > MAX_SCRYPT_MEMORY_BYTES) {
    return null;
  }
  if (!SCRYPT_SALT_HEX_PATTERN.test(saltHex) || saltHex.length % 2 !== 0) {
    return null;
  }
  if (!SCRYPT_KEY_HEX_PATTERN.test(keyHex)) {
    return null;
  }

  return {
    N,
    r,
    p,
    salt: Buffer.from(saltHex, "hex"),
    key: Buffer.from(keyHex, "hex"),
  };
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function isLegacySha256PinHash(pinHash: string | null | undefined): boolean {
  return typeof pinHash === "string" && SHA256_HEX_PATTERN.test(pinHash);
}

export async function hashPin(pin: string): Promise<string> {
  if (!PIN_PATTERN.test(pin)) {
    throw new Error("PIN moet exact 4 cijfers bevatten");
  }

  const { current } = resolvePinPeppers();
  const salt = crypto.randomBytes(PIN_SCRYPT_PARAMS.saltBytes);
  const derivedKey = await deriveScryptKey(pin, current, salt, PIN_SCRYPT_PARAMS);

  return `scrypt$v1$${PIN_SCRYPT_PARAMS.N}$${PIN_SCRYPT_PARAMS.r}$${PIN_SCRYPT_PARAMS.p}$${salt.toString("hex")}$${derivedKey.toString("hex")}`;
}

async function verifyScryptHash(
  pin: string,
  storedHash: string,
  peppers: { current: string; previous: string }
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const parsed = parseScryptHash(storedHash);
  if (!parsed) {
    return { valid: false, needsRehash: false };
  }

  const scryptParams = {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    keyLen: PIN_SCRYPT_PARAMS.keyLen,
  };

  const candidate = await deriveScryptKey(pin, peppers.current, parsed.salt, scryptParams);
  if (candidate.length === parsed.key.length && crypto.timingSafeEqual(candidate, parsed.key)) {
    const needsRehash =
      parsed.N !== PIN_SCRYPT_PARAMS.N ||
      parsed.r !== PIN_SCRYPT_PARAMS.r ||
      parsed.p !== PIN_SCRYPT_PARAMS.p;
    return { valid: true, needsRehash };
  }

  if (peppers.previous.length > 0 && peppers.previous !== peppers.current) {
    const previousCandidate = await deriveScryptKey(
      pin,
      peppers.previous,
      parsed.salt,
      scryptParams
    );
    if (
      previousCandidate.length === parsed.key.length &&
      crypto.timingSafeEqual(previousCandidate, parsed.key)
    ) {
      return { valid: true, needsRehash: true };
    }
  }

  return { valid: false, needsRehash: false };
}

function verifyLegacySha256Hash(
  pin: string,
  storedHash: string
): { valid: boolean; needsRehash: boolean } {
  const candidateDigest = Buffer.from(hashToken(pin), "hex");
  const storedDigest = Buffer.from(storedHash, "hex");
  if (
    candidateDigest.length === storedDigest.length &&
    crypto.timingSafeEqual(candidateDigest, storedDigest)
  ) {
    return { valid: true, needsRehash: true };
  }
  return { valid: false, needsRehash: false };
}

export async function verifyPin(
  pin: string,
  storedHash: string
): Promise<{ valid: boolean; needsRehash: boolean }> {
  const peppers = resolvePinPeppers();

  if (!PIN_PATTERN.test(pin)) {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith("scrypt$")) {
    return verifyScryptHash(pin, storedHash, peppers);
  }

  if (isLegacySha256PinHash(storedHash)) {
    return verifyLegacySha256Hash(pin, storedHash);
  }

  return { valid: false, needsRehash: false };
}
