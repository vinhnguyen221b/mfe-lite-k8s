// Routing contract tests: packages/routing/routes.json, the router built from it, and the shell's proxy matcher.
import { describe, it, expect } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { ROUTES, createRouter, validateRoutes, zoneFor, type Routes } from "@mfe-lite/routing";
import { config as proxyConfig } from "../proxy";

const SHELL_PATHS = ["/", "/does-not-exist", "/horizontal", "/blogroll", "/docsify", "/fragmentation", "/_zonesx"];
const BLOG_PATHS = [
  "/blog",
  "/blog/hello-world",
  "/docs",
  "/docs/routing",
  "/fragments/latest-posts",
  "/fragments/latest-posts.css",
  "/_zones/blog/_next/static/chunks/a.js",
  "/_remotes/blog/mf-manifest.json",
];

describe("routes.json", () => {
  it("is a valid table", () => {
    expect(() => validateRoutes(ROUTES)).not.toThrow();
  });

  it("sends every path to the expected zone", () => {
    for (const path of SHELL_PATHS) expect(zoneFor(path), path).toBe("shell");
    for (const path of BLOG_PATHS) expect(zoneFor(path), path).toBe("blog");
    expect(zoneFor("/_next/static/chunks/a.js")).toBe("shell");
  });

  it("matches whole segments, like a Gateway API PathPrefix", () => {
    expect(zoneFor("/blog/")).toBe("blog");
    expect(zoneFor("/blogroll")).toBe("shell");
  });

  it("rejects tables a gateway could not apply unambiguously", () => {
    const table = (zones: Routes["zones"], defaultZone = "shell"): Routes => ({ defaultZone, zones });
    expect(() => validateRoutes(table({ blog: { local: 1, pathPrefixes: ["/blog"] } }))).toThrow(/defaultZone/);
    expect(() => validateRoutes(table({ shell: { local: 1, pathPrefixes: ["/x"] } }))).toThrow(/must not list/);
    expect(() =>
      validateRoutes(
        table({ shell: { local: 1 }, a: { local: 2, pathPrefixes: ["/docs"] }, b: { local: 3, pathPrefixes: ["/docs/api"] } }),
      ),
    ).toThrow(/overlaps/);
    for (const bad of ["docs", "/docs/", "/docs/:path*", "/docs/*"]) {
      expect(() => createRouter(table({ shell: { local: 1 }, a: { local: 2, pathPrefixes: [bad] } })), bad).toThrow();
    }
  });
});

describe("shell proxy matcher", () => {
  const matches = (url: string) => unstable_doesMiddlewareMatch({ config: proxyConfig, url });

  it("runs for the shell's own pages", () => {
    for (const path of SHELL_PATHS) expect(matches(path), path).toBe(true);
  });

  it("skips every path routes.json gives to the blog, and framework assets", () => {
    for (const path of [...BLOG_PATHS, "/_next/static/chunks/a.js"]) expect(matches(path), path).toBe(false);
  });
});
