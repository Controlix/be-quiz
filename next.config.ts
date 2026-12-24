import type { NextConfig } from "next";
import { parseAllowedDevOrigins } from "./src/lib/devOrigins";

const nextConfig: NextConfig = {
  output: "standalone",
  // All <Image> usages pass `unoptimized`; keep global to disable `/_next/image` and omit `sharp` (~18.5 MB)
  images: {
    unoptimized: true,
  },
  // Next.js 16 Turbopack's `instrumentation.js.nft.json` ignores this map, so `Dockerfile` also prunes Prisma WASM in `builder`
  outputFileTracingExcludes: {
    "**/*": [
      "./node_modules/@prisma/client/runtime/query_engine_bg.*.wasm-base64.*",
      "./node_modules/@prisma/client/runtime/query_compiler_bg.*.wasm-base64.*",
      "./node_modules/.prisma/client/query_engine_bg.wasm",
      "./node_modules/sharp/**/*",
      "./node_modules/@img/**/*",
    ],
  },
  allowedDevOrigins: parseAllowedDevOrigins(process.env.DEV_ALLOWED_ORIGINS),
};

export default nextConfig;
