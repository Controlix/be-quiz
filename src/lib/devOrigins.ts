const DEFAULT_DEV_ORIGINS = ["tinyx.local", "*.local", "localhost"] as const;

export function parseAllowedDevOrigins(envValue?: string): string[] {
  const customOrigins = (envValue ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return Array.from(new Set([...DEFAULT_DEV_ORIGINS, ...customOrigins]));
}
