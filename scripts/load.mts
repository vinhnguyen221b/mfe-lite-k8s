// Steady traffic through the gateway while something changes (a rollout, pods deleted):
//   node scripts/load.mts http://localhost:8081 60 8            # base URL, seconds, concurrent clients
//   node scripts/load.mts http://localhost:8081 60 8 --static   # also fetch every static file each answer names
// Requests a mix of both zones' pages, the fragment and the federated manifest, and prints the status codes per path,
// how often /horizontal came back with the fragment's fallback, and when errors happened. With --static, each page's
// framework files and the files the manifest names are fetched too, as a browser without a cache would, and any
// answer but 200 for them is a failure: that is what version skew looks like during a rollout. Exits 1 on any 5xx,
// network error or missing static file. Plain Node, no dependencies.
import { filesInHtml, filesInManifest } from "./static-files.mts";

const args = process.argv.slice(2);
const withStatic = args.includes("--static");
const [baseArg = "http://localhost:8081", secondsArg = "60", clientsArg = "8"] = args.filter((a) => a !== "--static");
const base = baseArg.replace(/\/$/, "");
const MANIFEST = "/_remotes/blog/mf-manifest.json";
const paths = ["/", "/horizontal", "/blog", "/docs/routing", "/fragments/latest-posts", MANIFEST];
const STATIC = "static files";
const counts = new Map<string, Map<string, number>>([...paths, ...(withStatic ? [STATIC] : [])].map((p) => [p, new Map()]));
const failures: string[] = [];
const start = Date.now();
const deadline = start + Number(secondsArg) * 1000;
let fallbacks = 0;
let total = 0;

async function request(path: string): Promise<{ outcome: string; body: string }> {
  try {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
    return { outcome: String(res.status), body: await res.text() };
  } catch (error) {
    const cause = (error as { cause?: { code?: string } }).cause;
    return { outcome: `error ${cause?.code ?? (error as Error).name}`, body: "" };
  }
}

function record(row: string, path: string, outcome: string, ok: boolean) {
  total++;
  const perRow = counts.get(row)!;
  perRow.set(outcome, (perRow.get(outcome) ?? 0) + 1);
  if (!ok) failures.push(`${((Date.now() - start) / 1000).toFixed(1)}s ${path} ${outcome}`);
}

async function client(offset: number) {
  for (let i = offset; Date.now() < deadline; i++) {
    const path = paths[i % paths.length];
    const { outcome, body } = await request(path);
    if (path === "/horizontal" && body.includes("data-slot-failed")) fallbacks++;
    record(path, path, outcome, /^[234]/.test(outcome));
    if (!withStatic || outcome !== "200") continue;
    const files = path === MANIFEST ? filesInManifest(body) : path.startsWith("/fragments") ? [] : filesInHtml(body);
    for (const file of files) {
      const answer = await request(file);
      record(STATIC, file, answer.outcome, answer.outcome === "200");
    }
  }
}

await Promise.all(Array.from({ length: Number(clientsArg) }, (_, i) => client(i)));
const seconds = (Date.now() - start) / 1000;
console.log(`${total} requests in ${seconds.toFixed(0)} s (${(total / seconds).toFixed(0)}/s), ${clientsArg} clients, ${base}`);
for (const [path, byOutcome] of counts) {
  console.log(`  ${path.padEnd(34)} ${[...byOutcome].map(([o, n]) => `${o}: ${n}`).join(", ")}`);
}
console.log(`  /horizontal with the fragment's fallback: ${fallbacks}`);
if (failures.length) {
  const at = (line: string) => line.split(" ")[0];
  console.log(`failures: ${failures.length}, from ${at(failures[0])} to ${at(failures[failures.length - 1])}; first ones:`);
  console.log(`  ${failures.slice(0, 8).join("\n  ")}`);
} else {
  console.log("failures: none");
}
process.exit(failures.length ? 1 : 0);
