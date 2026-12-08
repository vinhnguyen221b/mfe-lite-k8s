# Evidence

Recorded checks, newest first. Each section says how it was run and what came out.

## P1: containers (2026-12-08)

Setup: Docker Desktop 28.3.2 on Apple silicon (images are `linux/arm64`), Compose 2.38.2. Base
`node:24.23.0-alpine3.25`, pinned by digest. `docker compose up --build --wait`, gateway published on 8080.

### Build

- Three images, built in parallel in about 26 s with the base already pulled. Prune 4 to 14 s (one slow registry
  request), install 4.4 s for the blog's 128 packages and 1.4 s for the shell's 74, `next build` about 4 s each.
- Rebuilt after a docs change: both installs `CACHED`, about 13 s in all.
- **A change to the blog leaves the shell's image as it was.** With one line added to `apps/blog/lib-posts.ts`, the
  blog's layers changed and the shell's and gateway's layers and creation times stayed identical. Removing the line gave
  back the blog's earlier image from cache.
- `pnpm typecheck` passes for 4 packages and `pnpm test` runs 13 tests, all passing.

| Image | Size (compressed) | Added to the base | Inside |
|---|---|---|---|
| shell | 75.1 MB | 12.7 MB | `/app` 40.8 MB: standalone server, `.next/static` |
| blog | 75.2 MB | 12.8 MB | `/app` 42.1 MB: standalone server, `.next/static`, `public/` with `_remotes/blog` and the fragment CSS |
| gateway | 62.4 MB | 28 KB | `routes.json`, `match.ts`, `dev-gateway.ts`, `package.json` |

In every image: user `node` (uid 1000), and no `npm`, `npx`, `corepack` or `yarn` in `/usr/local/bin`.

### Running

```
/                                    200  zone=shell
/does-not-exist                      404  zone=shell
/horizontal                          200  zone=shell
/blogroll                            404  zone=shell
/blog                                200  zone=blog
/blog/hello-world                    200  zone=blog
/docs                                200  zone=blog
/docs/routing                        200  zone=blog
/fragments/latest-posts              200  zone=blog
/fragments/latest-posts.css          200  zone=blog
/_remotes/blog/mf-manifest.json      200  (static file)
/healthz                             200  zone=shell
```

- `/healthz` on each container: `{"status":"ok","zone":"shell","version":"local"}` and the same for `blog`.
- The blog's HTML references 14 files under `/_zones/blog/_next/` and none under bare `/_next/`. Of its 8 scripts and
  stylesheets, 5 answer 404 under bare `/_next/` and 3 answer 200 there: those 3 have the same name in both builds,
  and the names are content hashes.
- Filesystem: `touch /app/x` fails with `Read-only file system`; `.next/cache` and `/tmp` are writable. The container
  reports `ReadonlyRootfs=true`, `CapDrop=[ALL]`, `no-new-privileges:true`, `User=node`. Nothing in the logs about
  writes.

In the browser, through http://localhost:8080:

| Check | Result |
|---|---|
| `/horizontal` | Fragment in an open shadow root with 2 posts, 0 `.posts li` on the page itself; manifest, `blog.<hash>.js` and the exposed chunk load with 200; no console errors |
| Shared context | Button `data-store="shell"`. Three real clicks: button 3, the shell's panel 3, the ♥ in the header 3, `localStorage` 3 |
| `docker compose stop blog` | `/` 200, `/horizontal` 200 with both fallbacks (fragment on the server, federated slot after `RUNTIME-003`), header keeps 3; `/blog` and the manifest 502, body `The blog zone is not reachable at http://blog:3001` |
| `docker compose start blog` | Healthy again; `/horizontal` has its shadow root and `/blog` answers 200, without restarting the shell or the gateway (restart count 0) |
| `/docs/containers` | The new article renders from the blog's new image |

Stopping (`docker compose stop <service>`): gateway 0.27 s, exit 0 (its `SIGTERM` handler); shell 0.17 s and blog
0.15 s, exit 143 (Next.js exits on `SIGTERM` itself). Nothing waits for Docker's 10 s kill.

### Scan

Grype 0.122.1 (`anchore/grype`, pinned by digest), vulnerability database built 2026-12-08, on `docker save` archives:
the scanner got no Docker socket.

| Image | Critical | High | Medium | Where |
|---|---|---|---|---|
| shell, blog, gateway (each) | 0 | 9 | 0 | Alpine's `busybox`, `busybox-binsh`, `ssl_client` 1.38.0-r9: CVE-2026-38753, -38754, -38755, no fix published |
| `node:24-alpine` itself | 0 | 31 | 6 | The same 9, plus 28 in the npm that ships in the image (`tar`, `glob`, `minimatch`), all with fixes |

No finding is in the apps' own dependencies. Docker Scout, the scanner built into Docker Desktop, needs a Docker
account. Trivy, the scanner the plan named, was not pulled: in March 2026 a malicious release (v0.69.4) and
malicious Docker Hub images (0.69.5, 0.69.6) were published under its name
([GHSA-69fq-xp46-6x23](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)). The CI phase
will pin whichever scanner it uses by digest.

### Findings

- **`next start` warns against a standalone build**, so standalone is opt-in: the Dockerfiles set
  `NEXT_OUTPUT=standalone` and `next.config.ts` reads it. `turbo.json` declares the variable for the build task;
  Turborepo's strict environment mode passes only declared variables to a task.
- **An image's id changes on every build** even when every layer is cached. Docker Desktop stores a manifest list with
  a provenance attestation, and that carries the build time. To tell whether an image changed, compare its layers.
- **A Dockerfile inside the app's folder is part of the app's sources** for `turbo prune`, so editing a comment in
  `apps/shell/Dockerfile` rebuilt the shell. `.dockerignore` now leaves Dockerfiles out of the context.
- **The same commit gives the remote's entry a different name locally and in the image**: `blog.6eaa8fd60f.js` against
  `blog.27eb14bc09.js`, the module ids inside differ (`"Bc"` against `"B"`), while the exposed chunk has the same name
  in both. Builds in one environment agree with each other; P4, which keeps old releases' files, should compare files
  built the same way.
- **Deleting a file in a later layer does not shrink an image.** Removing npm took its 28 findings out of the scan but
  saved no bytes; the base layer still holds them.

## P0: local spike (2026-12-08)

Setup: Node 24.18, pnpm 10.33, Next.js 16.4.6 (Turbopack), React 19.3.0, `@module-federation/runtime` and
`@module-federation/rsbuild-plugin` 2.9.7, Rsbuild 2.3.8. Production builds started with `next start` (blog on 3101,
shell on 3100 with `BLOG_INTERNAL_URL=http://127.0.0.1:3101`) behind the dev gateway on 3024.

### Build and tests

- `pnpm typecheck`: 4 packages pass.
- `pnpm test`: 13 tests pass (routing contract 6, shared likes 7).
- `pnpm build`: the blog runs `rsbuild build` then `next build`; both apps build.
- The lockfile holds no `@vercel/*`, no `remote-components` and no `follow-redirects`.

### Routing through the gateway

```
/                                    200  zone=shell
/does-not-exist                      404  zone=shell
/horizontal                          200  zone=shell
/blogroll                            404  zone=shell
/blog                                200  zone=blog
/blog/hello-world                    200  zone=blog
/docs                                200  zone=blog
/docs/routing                        200  zone=blog
/fragments/latest-posts              200  zone=blog
/fragments/latest-posts.css          200  zone=blog
/_remotes/blog/mf-manifest.json      200  (static file, served by the blog; proxy.ts does not run for it)
```

- The blog's HTML references 14 files under `/_zones/blog/_next/` and none under bare `/_next/`.
- A chunk only the blog has: `/_zones/blog/_next/static/chunks/<name>.js` 200, `/_next/static/chunks/<name>.js` 404.
- Links: `/horizontal` → Blog in the header is a new document (cross-zone `<a>`); `/blog` → Docs keeps the document
  (same-zone `next/link`).

### The horizontal page

Server HTML of `/horizontal` (curl): the fragment arrives inside `<template shadowrootmode="open">` with both posts; the
federated slot holds `Loading Reactions…`.

In the browser:

| Check | Result |
|---|---|
| Fragment | Open shadow root with 2 posts and its stylesheet; `document.querySelectorAll('.posts li')` on the page finds 0 |
| Federated module | `mf-manifest.json`, `blog.<hash>.js` (remoteEntry) and `__federation_expose_Reactions.<hash>.js` load through the gateway; no console errors |
| Shared context | The button has `data-store="shell"`. Three real clicks: button 3, the shell's panel 3, the ♥ in the shell's header 3, `localStorage` 3 |
| Client-side navigation `/` → `/horizontal` | Same document; the shadow root is built by `ShadowFragment` (2 posts, no inert template left); button still `data-store="shell"` |
| Blog post page `/blog/hello-world` | The button uses the blog's own provider (`data-store="blog"`); two clicks take the count from 3 to 5 |
| Negative control, remote built with `MF_SHARE_LIKES=0` | The manifest lists `react/jsx-runtime` and `react` as shared, not the context. The card renders, the button is `data-store="none"`, disabled, at 0; two clicks leave the header at 3 |
| Blog stopped | `/` 200, `/horizontal` 200 with both slots showing their fallback (the fragment on the server, the federated module in the browser after `RUNTIME-003`), header and panel keep 3; `/blog` 502 from the gateway |
| `pnpm dev` | Same page through the gateway: shadow root, federated button, a Like takes the header from 5 to 6; an edit to the shell's page shows up in the open page without a reload (hot reload through the gateway) |

### Findings

- **Hydration and declarative shadow DOM.** Rendering the same `<template shadowrootmode>` markup on the client made
  hydration disagree with the DOM, where the parser had already turned the template into a shadow root. `ShadowFragment`
  now renders the template only on the server and an empty `<div>` in the browser, which is what the parsed DOM holds.
- **The fragment's stylesheet is requested twice** on a full page load. The fragment comes in a streamed Suspense
  boundary (`<div hidden id="S:0">`); React's inline script moves it into place after the parser has built the shadow
  root, and the moved `<link>` is processed again. The second request is a cache revalidation (about 300 bytes).
- **`next start` does not serve files added to `public/` after it started.** Rebuilding the remote under a running blog
  updated `mf-manifest.json` (same name) but its new `remoteEntry` (new hash) answered 404, and the shell showed the
  fallback. The blog's build runs Rsbuild before `next build`, and an image would contain both, so a release is never
  in that state; it matters for the "keep old files" work in P4.
- **The remote's entry carries its own federation runtime**: `blog.<hash>.js` is 123.5 KB, 34.3 KB gzipped, against
  1.1 KB for the exposed button. Rsbuild also writes an unused `index.<hash>.js` entry of about the same size.
- **`remoteEntry` loads as a script, not with `fetch()`**: the manifest says `"type": "global"`, and its 404 above was
  reported as a `ScriptNetworkError`. On another origin, then, only the manifest's `fetch()` should need CORS. Not
  tested yet.
