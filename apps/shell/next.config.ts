import type { NextConfig } from "next";

// The default zone: it answers every path routes.json gives to no other zone, and keeps the bare /_next prefix.
// No platform plugin: the gateway in front of the zones does the routing, so this is a plain Next.js app.
const nextConfig: NextConfig = {
  transpilePackages: ["@mfe-lite/ui", "@mfe-lite/routing"],
};

export default nextConfig;
