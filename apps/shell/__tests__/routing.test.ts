// Routing contract tests: packages/routing/routes.json, the router built from it, the shell's proxy matcher and the
// cluster's HTTPRoutes generated from the same table.
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import {
  CLUSTER,
  ROUTES,
  createRouter,
  httpRoutesYaml,
  previewRoutesTemplate,
  validateRoutes,
  zoneFor,
  type Routes,
} from "@mfe-lite/routing";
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

  it("keeps every static prefix inside its own zone's paths", () => {
    for (const [zone, config] of Object.entries(ROUTES.zones)) {
      for (const prefix of config.staticPrefixes ?? []) expect(zoneFor(`${prefix}/a.js`), prefix).toBe(zone);
    }
    const table = (zones: Routes["zones"]): Routes => ({ defaultZone: "shell", zones });
    const blog = { local: 2, pathPrefixes: ["/blog"] };
    expect(() =>
      validateRoutes(table({ shell: { local: 1, staticPrefixes: ["/blog/static"] }, blog })),
    ).toThrow(/lies in the paths of zone "blog"/);
    expect(() =>
      validateRoutes(table({ shell: { local: 1 }, blog: { ...blog, staticPrefixes: ["/_next/static"] } })),
    ).toThrow(/lies in the paths of zone "shell"/);
    expect(() => validateRoutes(table({ shell: { local: 1, staticPrefixes: ["/_next/static/"] } }))).toThrow(/trailing/);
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

describe("cluster routes", () => {
  const committed = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
  const values = (yaml: string) => [...yaml.matchAll(/value: (\S+)/g)].map((m) => m[1]);
  const staticPrefixes = Object.values(ROUTES.zones).flatMap((config) => config.staticPrefixes ?? []);

  it("the committed files are what routes.json generates (run pnpm routes:k8s)", () => {
    expect(committed("deploy/platform/routes.yaml")).toBe(httpRoutesYaml(ROUTES));
    expect(committed("deploy/charts/preview/templates/routes.yaml")).toBe(previewRoutesTemplate(ROUTES));
  });

  it("gives the default zone / and every other zone exactly its prefixes, then sends static prefixes to storage", () => {
    const zones = ["/", ...(ROUTES.zones.blog.pathPrefixes ?? [])];
    expect(values(httpRoutesYaml(ROUTES))).toEqual([...zones, ...staticPrefixes]);
    const rewrites = [...httpRoutesYaml(ROUTES).matchAll(/replacePrefixMatch: (\S+)/g)].map((m) => m[1]);
    expect(rewrites).toEqual(staticPrefixes.map((prefix) => `/${CLUSTER.staticFiles.bucket}${prefix}`));
  });

  it("uploads, in every environment, exactly the static prefixes of each zone", () => {
    for (const env of ["kind"]) {
      for (const [zone, config] of Object.entries(ROUTES.zones)) {
        const values = committed(`deploy/envs/${env}/${zone}.yaml`);
        const uploaded = [...values.matchAll(/^\s+to: (\S+)$/gm)].map((m) => `/${m[1]}`);
        expect(uploaded, `${env}/${zone}`).toEqual(config.staticPrefixes ?? []);
      }
    }
  });

  it("has preview values for every zone", () => {
    for (const zone of Object.keys(ROUTES.zones)) expect(() => committed(`deploy/envs/preview/${zone}.yaml`)).not.toThrow();
  });

  it("gives a preview the zone routes for its hostname, and no route to storage", () => {
    const template = previewRoutesTemplate(ROUTES);
    expect(values(template)).toEqual(["/", ...(ROUTES.zones.blog.pathPrefixes ?? [])]);
    expect(template.match(/hostnames:/g)).toHaveLength(Object.keys(ROUTES.zones).length);
    expect(template).not.toMatch(/^  namespace:|URLRewrite/m);
  });
});
