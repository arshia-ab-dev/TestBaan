import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

if (process.env.NODE_ENV === "development" && process.env.DB_DRIVER !== "sqlite") {
  try {
    initOpenNextCloudflareForDev();
  } catch {}
}

const nextConfig: NextConfig = {};

export default nextConfig;