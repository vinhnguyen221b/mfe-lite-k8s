# Evidence

Recorded checks, newest first. Each section says how it was run and what came out.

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
