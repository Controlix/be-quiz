import type { NextConfig } from "next";
import { parseAllowedDevOrigins } from "./src/lib/devOrigins";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: parseAllowedDevOrigins(process.env.DEV_ALLOWED_ORIGINS),
};

export default nextConfig;
