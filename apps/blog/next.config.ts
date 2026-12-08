import type { NextConfig } from "next";

// A child zone. /_next belongs to the shell, so the blog's framework assets get their own prefix, which
// routes.json gives to this zone: /_zones/blog/_next/... (the Next.js multi-zones pattern). Routes have no basePath:
// app/blog, app/docs and app/fragments answer at the paths routes.json lists.
const nextConfig: NextConfig = {
  assetPrefix: "/_zones/blog",
  transpilePackages: ["@mfe-lite/ui", "@mfe-lite/routing"],
};

export default nextConfig;
