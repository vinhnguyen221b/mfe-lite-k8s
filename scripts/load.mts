// Steady traffic through the gateway while something changes (a rollout, pods deleted):
//   node scripts/load.mts http://localhost:8081 60 8      # base URL, seconds, concurrent clients
// Requests a mix of both zones' pages, the fragment and the federated manifest, and prints the status codes per path,
// how often /horizontal came back with the fragment's fallback, and when errors happened. Exits 1 on any 5xx or
// network error. Plain Node, no dependencies.
const [baseArg = "http://localhost:8081", secondsArg = "60", clientsArg = "8"] = process.argv.slice(2);
const base = baseArg.replace(/\/$/, "");
const paths = ["/", "/horizontal", "/blog", "/docs/routing", "/fragments/latest-posts", "/_remotes/blog/mf-manifest.json"];
const counts = new Map<string, Map<string, number>>(paths.map((p) => [p, new Map()]));
const failures: string[] = [];
const start = Date.now();
const deadline = start + Number(secondsArg) * 1000;
let fallbacks = 0;
let total = 0;

async function client(offset: number) {
  for (let i = offset; Date.now() < deadline; i++) {
    const path = paths[i % paths.length];
    let outcome: string;
    try {
      const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
      const body = await res.text();
      outcome = String(res.status);
      if (path === "/horizontal" && body.includes("data-slot-failed")) fallbacks++;
    } catch (error) {
      const cause = (error as { cause?: { code?: string } }).cause;
      outcome = `error ${cause?.code ?? (error as Error).name}`;
    }
    total++;
    const perPath = counts.get(path)!;
    perPath.set(outcome, (perPath.get(outcome) ?? 0) + 1);
    if (!/^[234]/.test(outcome)) failures.push(`${((Date.now() - start) / 1000).toFixed(1)}s ${path} ${outcome}`);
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
