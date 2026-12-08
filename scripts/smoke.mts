// The routing and page checks recorded in EVIDENCE.md, runnable against any place the site runs:
//   node scripts/smoke.mts http://localhost:3024    # dev gateway
//   node scripts/smoke.mts http://localhost:8080    # Compose
//   node scripts/smoke.mts http://localhost:8081    # kind
// Prints one line per check and exits 1 if any fails. Plain Node, no dependencies.
const base = (process.argv[2] ?? "http://localhost:3024").replace(/\/$/, "");
const results: { ok: boolean; name: string; detail: string }[] = [];
const check = (name: string, ok: boolean, detail = "") => results.push({ ok, name, detail });

async function get(path: string) {
  const res = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  return { status: res.status, zone: res.headers.get("x-mfe-zone"), body: await res.text() };
}

// Status and the zone that answered (x-mfe-zone; static files carry none).
const routing: [path: string, status: number, zone: string | null][] = [
  ["/", 200, "shell"],
  ["/does-not-exist", 404, "shell"],
  ["/horizontal", 200, "shell"],
  ["/blogroll", 404, "shell"],
  ["/blog", 200, "blog"],
  ["/blog/hello-world", 200, "blog"],
  ["/docs", 200, "blog"],
  ["/docs/routing", 200, "blog"],
  ["/fragments/latest-posts", 200, "blog"],
  ["/fragments/latest-posts.css", 200, "blog"],
  ["/_remotes/blog/mf-manifest.json", 200, null],
];
for (const [path, status, zone] of routing) {
  const res = await get(path);
  check(`${path} -> ${status} ${zone ?? "(static)"}`, res.status === status && res.zone === zone, `got ${res.status} ${res.zone}`);
}

// The horizontal page: the fragment arrives in a declarative shadow root, the federated slot is a placeholder.
const horizontal = await get("/horizontal");
check("/horizontal holds the fragment in a shadow root", horizontal.body.includes('<template shadowrootmode="open">'));
check("/horizontal lists both posts", ["Hello, world", "Why microfrontends"].every((t) => horizontal.body.includes(t)));
check("/horizontal has no fallback", !horizontal.body.includes("data-slot-failed"));

// The blog's framework files live under its own prefix, apart from the shell's /_next.
const blog = await get("/blog");
const assets = [...new Set(blog.body.match(/\/_zones\/blog\/_next\/static\/[^"\\]+\.(?:js|css)/g) ?? [])];
check("/blog references its files under /_zones/blog/_next", assets.length > 0, `${assets.length} files`);
check("/blog references nothing under bare /_next", !/["(]\/_next\//.test(blog.body));
let prefixedOk = 0;
let bareMissing = 0;
for (const asset of assets) {
  if ((await get(asset)).status === 200) prefixedOk++;
  if ((await get(asset.replace("/_zones/blog", ""))).status === 404) bareMissing++;
}
check("every blog file answers under its prefix", prefixedOk === assets.length, `${prefixedOk}/${assets.length}`);
check("some blog files exist only under the prefix", bareMissing > 0, `${bareMissing} answer 404 at bare /_next`);

// The federated module: the manifest names an entry and an exposed chunk, both served by the blog.
const manifest = JSON.parse((await get("/_remotes/blog/mf-manifest.json")).body);
const files = [manifest.metaData.remoteEntry.name, ...manifest.exposes.flatMap((e: { assets: { js: { sync: string[] } } }) => e.assets.js.sync)];
for (const file of files) {
  const status = (await get(`${manifest.metaData.publicPath}${file}`)).status;
  check(`federated file ${file}`, status === 200, `got ${status}`);
}

for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"}  ${r.name}${r.detail && !r.ok ? `  (${r.detail})` : ""}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`${results.length - failed}/${results.length} checks passed against ${base}`);
process.exit(failed ? 1 : 0);
