import path from "node:path";
import type { NextConfig } from "next";

// The default zone: it answers every path routes.json gives to no other zone, and keeps the bare /_next prefix.
// No platform plugin: the gateway in front of the zones does the routing, so this is a plain Next.js app.
// The image build sets NEXT_OUTPUT=standalone: next build then also emits a self-contained server (.next/standalone)
// with only the files it needs, traced from the workspace root so the workspace packages are included. Local builds
// leave it off, because "next start" warns against a standalone build.
const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  transpilePackages: ["@mfe-lite/ui", "@mfe-lite/routing"],
};

export default nextConfig;
