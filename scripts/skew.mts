// Version skew: are one release's static files still served after the next release is rolled out?
//   node scripts/skew.mts save  http://localhost:8081 release-a.json   # while release A runs
//   node scripts/skew.mts check http://localhost:8081 release-a.json   # after release B has replaced it
// "save" reads the pages a visitor might have open, and the federated module's manifest, and writes down every
// static file they name. "check" requests those files again and counts the answers: a browser that still shows a
// page of release A asks for exactly these files when it loads a chunk it has not loaded yet. Exits 1 when any file
// is gone. Plain Node, no dependencies.
import { readFileSync, writeFileSync } from "node:fs";
import { filesInHtml, filesInManifest } from "./static-files.mts";

const [mode, baseArg, file] = process.argv.slice(2);
if (!["save", "check"].includes(mode) || !baseArg || !file) {
  console.error("usage: node scripts/skew.mts save|check <base URL> <file>");
  process.exit(2);
}
const base = baseArg.replace(/\/$/, "");
const PAGES = ["/", "/horizontal", "/blog", "/blog/hello-world", "/docs", "/docs/routing"];
const MANIFEST = "/_remotes/blog/mf-manifest.json";

async function text(path: string) {
  const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.text();
}

if (mode === "save") {
  const files = new Set<string>();
  for (const page of PAGES) for (const f of filesInHtml(await text(page))) files.add(f);
  for (const f of filesInManifest(await text(MANIFEST))) files.add(f);
  writeFileSync(file, JSON.stringify({ base, savedAt: new Date().toISOString(), files: [...files].sort() }, null, 2));
  console.log(`saved ${files.size} static files named by ${PAGES.length} pages and the federated manifest to ${file}`);
} else {
  const saved: { savedAt: string; files: string[] } = JSON.parse(readFileSync(file, "utf8"));
  const byStatus = new Map<number, string[]>();
  for (const path of saved.files) {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(10_000) });
    await res.arrayBuffer();
    byStatus.set(res.status, [...(byStatus.get(res.status) ?? []), path]);
  }
  const summary = [...byStatus].map(([status, paths]) => `${status}: ${paths.length}`).join(", ");
  console.log(`${saved.files.length} files saved at ${saved.savedAt}, requested again: ${summary}`);
  for (const [status, paths] of byStatus) {
    if (status !== 200) console.log(`  ${status}\n    ${paths.join("\n    ")}`);
  }
  process.exit(byStatus.size === 1 && byStatus.has(200) ? 0 : 1);
}
