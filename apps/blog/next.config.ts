import path from "node:path";
import type { NextConfig } from "next";

// A child zone. /_next belongs to the shell, so the blog's framework assets get their own prefix, which
// routes.json gives to this zone: /_zones/blog/_next/... (the Next.js multi-zones pattern). Routes have no basePath:
// app/blog, app/docs and app/fragments answer at the paths routes.json lists.
// The image build sets NEXT_OUTPUT=standalone: next build then also emits a self-contained server (.next/standalone)
// with only the files it needs, traced from the workspace root so the workspace packages are included. Local builds
// leave it off, because "next start" warns against a standalone build.
const nextConfig: NextConfig = {
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  assetPrefix: "/_zones/blog",
  transpilePackages: ["@mfe-lite/ui", "@mfe-lite/routing"],
};

export default nextConfig;
