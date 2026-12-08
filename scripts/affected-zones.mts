// Which zones a change touches, so CI builds and deploys only those:
//   node scripts/affected-zones.mts <base-commit> [extra,zones]
// The zones are the keys of routes.json; zone "blog" is package @mfe-lite/blog with apps/blog/Dockerfile. A zone is
// affected when Turborepo says its package is: a file in it changed, a workspace package it uses changed (packages/ui,
// packages/routing), or a file every package depends on changed (the lockfile, the root package.json). Files outside
// the packages (docs, deploy/, scripts/, .github/) affect no zone. The base is any revision git knows (a SHA, HEAD~1);
// without a usable one (a first push sends zeros, a force push an unknown commit) every zone is affected. Zones named
// in the second argument are added. Prints a JSON array, e.g. ["blog"].
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [base = "", extra = ""] = process.argv.slice(2);
const routes = JSON.parse(readFileSync(new URL("../packages/routing/routes.json", import.meta.url), "utf8"));
const zones = Object.keys(routes.zones);

function resolveCommit(revision: string): string | undefined {
  if (!revision || /^0+$/.test(revision)) return undefined;
  try {
    return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${revision}^{commit}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
}

let affected = zones;
const baseCommit = resolveCommit(base);
if (baseCommit) {
  const output = execFileSync("pnpm", ["exec", "turbo", "ls", "--affected", "--output=json"], {
    encoding: "utf8",
    env: { ...process.env, TURBO_SCM_BASE: baseCommit, TURBO_SCM_HEAD: "HEAD", TURBO_TELEMETRY_DISABLED: "1" },
  });
  const packages: string[] = JSON.parse(output).packages.items.map((p: { name: string }) => p.name);
  affected = zones.filter((zone) => packages.includes(`@mfe-lite/${zone}`));
}

const requested = extra.split(",").map((z) => z.trim()).filter(Boolean);
const unknown = requested.filter((z) => !zones.includes(z));
if (unknown.length) throw new Error(`Not zones in routes.json: ${unknown.join(", ")}`);
console.log(JSON.stringify(zones.filter((zone) => affected.includes(zone) || requested.includes(zone))));
