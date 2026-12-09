// The static files a page or the federated module needs, as URL paths: shared by scripts/load.mts and
// scripts/skew.mts. Plain Node, no dependencies.

// A Next.js zone's files: /_next/static/... for the shell, /_zones/<zone>/_next/static/... for a zone with an asset
// prefix. The HTML names them in tags and, escaped, in the React Server Components payload. A name must end in a
// file extension, so prose that mentions "/_next/static/..." is not taken for a file.
const NEXT_FILE = /(?:\/_zones\/[a-z0-9-]+)?\/_next\/static\/[\w~.\/-]*\w\.[a-z0-9]+(?![\w~.\/-])/g;

/** Every framework file a page's HTML names. */
export function filesInHtml(html: string): string[] {
  return [...new Set(html.match(NEXT_FILE) ?? [])];
}

type Assets = { js: { sync: string[]; async: string[] }; css: { sync: string[]; async: string[] } };
type Manifest = {
  metaData: { publicPath: string; remoteEntry: { name: string } };
  exposes: { assets: Assets }[];
};

/** The remote entry and every file an exposed module loads, from a Module Federation mf-manifest.json. */
export function filesInManifest(json: string): string[] {
  const manifest: Manifest = JSON.parse(json);
  const { publicPath, remoteEntry } = manifest.metaData;
  const exposed = manifest.exposes.flatMap(({ assets }) => [
    ...assets.js.sync,
    ...assets.js.async,
    ...assets.css.sync,
    ...assets.css.async,
  ]);
  return [...new Set([remoteEntry.name, ...exposed].map((file) => publicPath + file))];
}
