import { defineConfig } from "@rsbuild/core";
import { pluginReact } from "@rsbuild/plugin-react";
import { pluginModuleFederation } from "@module-federation/rsbuild-plugin";

// The blog's Module Federation remote: components the shell loads in the browser at run time. Built by Rsbuild, apart
// from the blog's Next.js build, into public/_remotes/blog/, which the blog zone serves and routes.json gives to the
// blog. Its mf-manifest.json is what the shell's runtime reads.
//
// MF_SHARE_LIKES=0 builds the negative control: the remote then bundles its own copy of the likes context, which no
// provider on the shell's page belongs to, so the Like button is disconnected.
const shareLikes = process.env.MF_SHARE_LIKES !== "0";

// import: false: the remote never ships a copy and always takes the host's. Without a host copy it fails to load,
// which the shell's slot turns into a fallback, rather than running with a second React.
const fromHost = { singleton: true, import: false, requiredVersion: false } as const;

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginModuleFederation({
      name: "blog",
      exposes: { "./Reactions": "./remote/reactions-card.tsx" },
      shared: {
        react: fromHost,
        "react/jsx-runtime": fromHost,
        ...(shareLikes ? { "@mfe-lite/ui/likes-context": fromHost } : {}),
      },
      dts: false,
    }),
  ],
  source: { entry: { index: "./remote/index.ts" } },
  // public/ belongs to Next.js, and the output lands inside it; Rsbuild must not copy it into itself.
  server: { publicDir: false },
  output: {
    distPath: { root: "public/_remotes/blog" },
    assetPrefix: "/_remotes/blog/",
    cleanDistPath: true,
  },
  tools: { htmlPlugin: false },
});
