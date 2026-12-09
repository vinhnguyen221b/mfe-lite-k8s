// The routing contract, with no imports, so the dev gateway can run it with plain Node.
//
// routes.json names a default zone and, for every other zone, the path prefixes it owns. A prefix matches whole
// path segments, like PathPrefix in the Kubernetes Gateway API: "/blog" matches /blog and /blog/hello, never
// /blogroll. Every path that no prefix claims belongs to the default zone.

export type ZoneConfig = {
  /** Port of the zone's dev server, used by the dev gateway. */
  local: number;
  /** Path prefixes this zone owns. The default zone has none. */
  pathPrefixes?: string[];
  /**
   * Prefixes, inside the paths this zone owns, where it serves only files whose names carry a hash of their content,
   * so a file never changes once published. A cluster's gateway sends them to object storage, which keeps every
   * release's files (deploy/charts/mfe-app uploads them); everywhere else the zone serves them itself.
   */
  staticPrefixes?: string[];
};

export type Routes = {
  defaultZone: string;
  zones: Record<string, ZoneConfig>;
};

/** True when `path` is `prefix` itself or lies under it, segment by segment. */
export function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

const PREFIX = /^\/[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*$/;

/** Throws on a table the gateway could not apply unambiguously. */
export function validateRoutes(routes: Routes): void {
  const zones = Object.keys(routes.zones);
  if (!zones.includes(routes.defaultZone)) {
    throw new Error(`defaultZone "${routes.defaultZone}" is not one of the zones: ${zones.join(", ")}`);
  }
  if (routes.zones[routes.defaultZone].pathPrefixes?.length) {
    throw new Error(`The default zone "${routes.defaultZone}" owns every unclaimed path; it must not list prefixes`);
  }
  const owners: { prefix: string; zone: string }[] = [];
  for (const [zone, config] of Object.entries(routes.zones)) {
    for (const prefix of config.pathPrefixes ?? []) {
      if (!PREFIX.test(prefix)) {
        throw new Error(`Prefix "${prefix}" of zone "${zone}" must start with "/", have no trailing "/" and no patterns`);
      }
      const clash = owners.find((o) => underPrefix(prefix, o.prefix) || underPrefix(o.prefix, prefix));
      if (clash) {
        throw new Error(`Prefix "${prefix}" of zone "${zone}" overlaps "${clash.prefix}" of zone "${clash.zone}"`);
      }
      owners.push({ prefix, zone });
    }
  }
  // A static prefix must lie in its own zone's paths, so a gateway without object storage (the dev gateway, Compose)
  // still sends those files to the zone that built them.
  for (const [zone, config] of Object.entries(routes.zones)) {
    for (const prefix of config.staticPrefixes ?? []) {
      if (!PREFIX.test(prefix)) {
        throw new Error(`Static prefix "${prefix}" of zone "${zone}" must start with "/", have no trailing "/" and no patterns`);
      }
      const owner = owners.find((o) => underPrefix(prefix, o.prefix))?.zone ?? routes.defaultZone;
      if (owner !== zone) {
        throw new Error(`Static prefix "${prefix}" of zone "${zone}" lies in the paths of zone "${owner}"`);
      }
    }
  }
}

/** Returns a function that names the zone owning a path (no query string, no fragment). */
export function createRouter(routes: Routes): (path: string) => string {
  validateRoutes(routes);
  const table = Object.entries(routes.zones).flatMap(([zone, config]) =>
    (config.pathPrefixes ?? []).map((prefix) => ({ prefix, zone })),
  );
  return (path) => table.find((entry) => underPrefix(path, entry.prefix))?.zone ?? routes.defaultZone;
}
