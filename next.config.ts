import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [],
  experimental: {},
  // Preview hosts proxy the dev server under their own origin, so allow them to load dev resources (HMR, chunks).
  allowedDevOrigins: ["*.freebuff.site", "*.agent37.app"],
};

export default nextConfig;
