// The shell's Module Federation runtime: browser only, no bundler plugin. Next.js keeps building the shell with
// Turbopack; this module just tells the runtime where the remotes are and which of the shell's modules they must use.
import * as React from "react";
import * as JsxRuntime from "react/jsx-runtime";
import * as LikesContext from "@mfe-lite/ui/likes-context";
import { createInstance } from "@module-federation/runtime";

// The blog's build writes this manifest, the blog zone serves it, and routes.json sends /_remotes/blog to the blog.
const BLOG_MANIFEST = process.env.NEXT_PUBLIC_BLOG_REMOTE_MANIFEST ?? "/_remotes/blog/mf-manifest.json";

// Shared modules are a contract between two deployments. The remote declares them with import: false, so it never
// brings a copy: React is the shell's (the copy Next.js renders with), and so is the likes context, which is how the
// blog's Like button finds the shell's LikesProvider.
const singleton = { singleton: true, requiredVersion: false as const };

let instance: ReturnType<typeof createInstance> | undefined;

function federation() {
  instance ??= createInstance({
    name: "shell",
    remotes: [{ name: "blog", entry: BLOG_MANIFEST }],
    shared: {
      react: { version: React.version, lib: () => React, shareConfig: singleton },
      "react/jsx-runtime": { version: React.version, lib: () => JsxRuntime, shareConfig: singleton },
      "@mfe-lite/ui/likes-context": { version: "0.0.0", lib: () => LikesContext, shareConfig: singleton },
    },
  });
  return instance;
}

/** Loads an exposed module such as "blog/Reactions" and returns its default export. Rejects when the remote is down. */
export async function loadRemoteComponent<P extends object>(id: string): Promise<React.ComponentType<P>> {
  const mod = await federation().loadRemote<{ default: React.ComponentType<P> }>(id);
  if (!mod?.default) throw new Error(`Remote module ${id} has no default export`);
  return mod.default;
}
