# Evidence

Recorded checks, newest first. Each section says how it was run and what came out.

## P4: static files and previews (2026-12-09)

Setup: the kind cluster of P3 (Envoy Gateway v1.10.0, Argo CD v3.6.4). Object store: SeaweedFS 4.57 (`weed server`,
one pod, a 1 GiB volume), S3 API only, anonymous read on bucket `static`, a key for the uploader that `up.sh` generates.
Uploads and pruning with rclone 1.76.0. MinIO, the usual choice here, was not used: its community edition is archived.
Load from this Mac with `scripts/load.mts --static`, which also fetches every static file each page and the federated
manifest name. Times are UTC.

### Version skew before the fix

Releases: A, the blog CI built at 84ce48e; B, the same blog with one visible change on the post page, built locally.
Every static file was served by the zone's pods. Load: 8 clients for 90 s; `kubectl set image` on the blog after 15 s.

| Rollout | Requests | Pages and fragment | Static files | Rollout window |
|---|---|---|---|---|
| B to A | 170,268 (1,891/s) | all 200 | 147,381 × 200, 187 × 404 between 16.6 s and 22.5 s | 03:21:55 to 03:22:03 |
| A to B | 167,921 (1,865/s) | all 200 | 194 × 404 between 16.9 s and 22.8 s | 03:23:43 to 03:23:51 |

- No `/horizontal` response used the fragment's fallback.
- `scripts/skew.mts`, run after each rollout on the 22 files the previous release's pages named: 19 still 200, 3 gone
  (404): one Next.js chunk, the federated remote's entry and its exposed module, the files whose content changed.

### With the files in object storage

- The routes: one HTTPRoute `static-files` in `mfe-static`, a `PathPrefix` rule per static prefix in `routes.json`,
  each rewritten to `/static<prefix>` on Service `object-store`. Longest prefix wins, so `/_zones/blog/_next/static`
  goes to the store while the rest of `/_zones/blog` stays with the blog.
- Upload Jobs (PreSync hooks of each zone's release): blog A 13 s for 27 files, blog B 5 s, shell 3 s, on a warm node;
  30 s each on a new cluster, image pulls included. Each Job also writes its list of files to `static-releases`.
- Files from the store answer `Server: SeaweedFS 30GB 4.57`, `Cache-Control: public, max-age=31536000, immutable`.
- The same B to A rollout under load, now through the store: 199,380 requests in 90 s (2,215/s), 172,798 static files,
  all 200, no failure, no fallback; rollout 03:29:17 to 03:29:25. Afterwards all 22 files of release B: 200.
- Compression by Envoy (BackendTrafficPolicy on the static route), the 22 files of release B: 531,620 bytes with
  Brotli, 579,799 with gzip, 1,464,976 without.

### A preview by hand

- A preview made by hand from the same templates (namespace `pr-0`, chart `deploy/charts/preview` and both zones with
  `deploy/envs/preview`): both routes `Accepted` for host `pr-0.localhost` only. `pnpm smoke` against
  `http://pr-0.localhost:8081`: 20 of 20, and against `localhost:8081` still 20 of 20. With release B in the preview's
  blog, `/blog/hello-world` showed B's change on `pr-0.localhost` and not on `localhost`.
- curl and Node's `fetch` resolve `pr-0.localhost` to the loopback address with no DNS entry.

### Through CI: a preview, then the merge

The change: pull request #1, a docs article with a client component (`/docs/static-files`), on the cluster made from
nothing by `up.sh` (with the fix below).

| Step | Time |
|---|---|
| Pull request opened; CI run 48224214965: check 28 s, blog images 47 s and 72 s, publish both zones, label | 03:52:58 to 03:55:11 |
| ApplicationSet creates `pr-1-base`, `pr-1-shell`, `pr-1-blog`; all `Synced` and `Healthy` | 03:56:26, 03:56:31 |
| `main` fast-forwarded to the pull request's head; GitHub marks it merged | 03:56:59 |
| CI run 48224722079: check 38 s, blog images 54 s and 67 s, publish, deploy; bot commit `deploy(kind): blog at 793e873` | 03:57:01 to 03:59:12 |
| Blog upload Job (28 files) | 03:59:49 to 03:59:52 |
| Blog Deployment changed; rolled out | 03:59:59; 04:00:05 |

- The preview's pods ran `blog:793e873…` and `shell:793e873…`. The shell's tag was made from main's image: its
  `/healthz` reported version 0f35d23. `/docs/static-files` answered 200 on `pr-1.localhost` and 404 on `localhost`;
  `pnpm smoke` against the preview: 20 of 20. In a browser on `http://pr-1.localhost:8081/docs/static-files`, the
  article's table showed all eight files it asked for answered by the zone itself.
- When checked at 04:00:05, the three Applications and namespace `pr-1` were gone.
- Load from 03:59:16 for 300 s, 8 clients: 668,419 requests (2,228/s), pages and fragment all 200, 584,595 static
  files all 200, no fallback, no failure. This release changed none of the 23 files the measured pages name, so the
  run shows a clean rollout through the store, not skew; the A/B runs above show skew.
- The shell did not roll: one ReplicaSet, revision 1.
- After the rollout: `/docs/static-files` 200 on `localhost`, `pnpm smoke` 20 of 20, the 23 files saved before all 200.
- A browser tab opened `/blog` at 03:53:34, before the rollout. At 04:00:13, after it, a click on a post (a
  client-side link) started a new document load (`performance.timeOrigin` 04:00:13.8; a variable set on the old page
  was gone), with no failed request and no console error. Next.js saw a server of another build and loaded the page in
  full. Then, within the new release, a click back to `/blog` kept the variable: a client-side navigation.
- The prune job, run by hand: "kept 3 release lists naming 55 files; deleted up to 0 unused files and 0 old lists".

### Findings

- Argo CD reports an Envoy Gateway `BackendTrafficPolicy` as `Progressing` ("Waiting for BackendTrafficPolicy status")
  until the route it targets exists. In the `platform` app (wave 0) it waited on a route of the `routes` app (wave 2):
  the first `up.sh` with P4 timed out after 6:54. Moved in d010a5e to `deploy/platform/route-policies.yaml`, synced by
  the `routes` app. On the cluster already stuck, the root app's running sync had to be terminated to pick that up.
- Envoy Gateway v1.10.0 accepts a BackendTrafficPolicy's `compressor` field and applies nothing: responses stayed
  uncompressed. The older `compression` field works, with a status warning that it goes away in v1.11.
- `rclone copy --files-from` ignores every other filter, `--min-age` included, so a prune built on it would delete
  files younger than the grace period. The prune job uses `--filter-from` with escaped, anchored rules instead.
- SeaweedFS answers a request for a "directory" such as `/_next/static/` with 200 and an empty
  `application/x-directory` body, where the pods answered 404. Nothing links there.
- An ApplicationSet pull request generator works without a token on a public repository; GitHub allows 60 anonymous
  requests an hour per address, and polling every 2 minutes uses 30.

## P3: CI/CD and GitOps (2026-12-08)

Setup: GitHub Actions on GitHub-hosted runners (`ubuntu-24.04` for amd64, `ubuntu-24.04-arm` for arm64), every action
pinned by commit SHA; images in GitHub's container registry under `ghcr.io/vinhnguyen221b/mfe-lite-k8s/<zone>`. Argo CD
v3.6.4 (chart argo-cd 10.20.6) on the same kind cluster as P2, following `main` of this public repository, polling
every 60 s plus up to 10 s of jitter. Times are UTC, from the runs and the cluster.

### Pipeline

| Run | Trigger | Zones | Jobs | Result |
|---|---|---|---|---|
| 48108058329 | push of 60c6f6d (the workflow, scripts, Argo CD apps) | `[]` | check, 31 s; the rest skipped | Nothing built: no package changed |
| 48108261433 | by hand, `zones=shell,blog` | shell, blog | check 26 s; images 1:12 to 2:17 each; publish; deploy 7 s. 3:32 in all | Bot commit d2be69a `deploy(kind): shell, blog at 60c6f6d` |
| 48111726206 | push of 8fa7e09 (`up.sh` only) | `[]` | check, 31 s | Ran at the same time as the next run; neither was cancelled |
| 48111789034 | push of 0478c00 (a blog post) | blog | check 24 s; blog amd64 and arm64 60 s each, with the cache warm; publish 21 s; deploy 19 s. 2:16 in all | Bot commit 8272da5 `deploy(kind): blog at 0478c00`, changing only `deploy/envs/kind/blog.yaml` |

- Each tag is an OCI index with `linux/amd64`, `linux/arm64` and an attestation for each. The blog's arm64 layers come
  to 71 MiB compressed.
- The registry serves the manifests without a login (HTTP 200 for an anonymous token): packages published from a
  public repository were public, so the cluster needs no pull secret.
- `turbo ls --affected` between 8fa7e09 and 0478c00 lists only `@mfe-lite/blog`.

### Cluster

- First `deploy/kind/up.sh` with Argo CD: the `platform` app, which then held the HTTPRoutes, stayed `Degraded`: both
  routes `Accepted=True`, `ResolvedRefs=False` (`BackendNotFound`), because the Services come from the zone apps in the
  next sync wave. The root app waited for wave 0 and `up.sh` timed out after 300 s. Fixed in d1fa174: the routes are
  their own app, synced last.
- Then from nothing: 234 s to `ready`. Apps `platform`, `blog`, `shell`, `routes` and `root` all `Synced` and
  `Healthy`; every pod runs `ghcr.io/vinhnguyen221b/mfe-lite-k8s/<zone>:60c6f6d…`; `pnpm smoke`: 20 of 20.

### One zone, then a rollback

| Step | Pushed | Bot commit | Deployment changed | Rolled out |
|---|---|---|---|---|
| Blog post (0478c00), CI run 48111789034 | 16:54:40 | 16:56:54 | 16:58:52 | 16:59:00 |
| Revert of the deploy commit (8783b2c), no CI run | 16:59:33 | | 17:01:59 | 17:02:06 |
| Revert of the revert (e2db01a), no CI run | 17:03:38 | | 17:04:00 | about 17:04:08 |

- After the blog post: the blog's `/healthz` reports 0478c00, the shell's still 60c6f6d. `/horizontal`, served by the
  shell, lists "One zone at a time" first; `/blog/one-zone-at-a-time` answers 200; `pnpm smoke`: 20 of 20.
- The shell did not roll. One ReplicaSet throughout (`shell-8697cb859b`, revision 1), its first two pods from 16:52:23
  never replaced. Its Deployment's generation went from 2 to 3 at 16:59:54: the autoscaler set `replicas` to 4 under
  the load below, which is a scale, not a rollout.
- The blog's rollback reused its previous ReplicaSet (`blog-5d877b5b87`, revision 1 became 3), and rolling forward
  reused the newer one (revision 2 became 4). No image was built for either.
- Load during the rollback, `pnpm load http://localhost:8081 240 8`: 423,171 requests in 240 s (1,763/s), all 200 on
  all six paths, no failure. 2 `/horizontal` responses used the fragment's fallback.
- Right after `kubectl rollout status` reported the rollback, one `/horizontal` still listed the new post; three more,
  2 s apart, did not. The shell's keep-alive connection reached an old blog pod during its 5 s of `preStop`.

### Findings

- **Argo CD checks HTTPRoutes, and that orders the sync.** A route whose backend Service is missing is `Degraded`, so a
  wave holding routes for zones in a later wave never becomes healthy. Routes go after the zones they point to.
- **Most of the time from push to pods is waiting.** CI took about 2 min. Argo CD then took 22 s, 118 s and 146 s to
  notice the three commits, more than the 60 s setting suggests. A cluster GitHub can reach would get a webhook.
- **Builds by diff need every run to finish.** A zone is built only by the run whose push changed it. If a later run
  cancelled it, or it failed, that change would never be built. Runs on `main` are not cancelled (each has its own
  concurrency group); a failed run is re-run, or the workflow is started by hand with the zones.
- **GitHub keeps one pending run per concurrency group and cancels the older one,** so a queued deploy could be lost.
  The deploy job has no concurrency group; it retries from the latest `main`, and `set-image.mts` refuses to move a tag
  to an older commit (`git merge-base --is-ancestor`).
- **A revert deploys without a build.** The bot's commits and their reverts touch only `deploy/envs`, which the
  workflow ignores; pushes made with the workflow's own token do not start workflows anyway.
- **`affected-zones.mts` first accepted only a full SHA** and built every zone for anything else, such as `HEAD~1`
  locally. CI always passes full SHAs; the script now resolves any revision.
- **Files outside the packages affect no zone,** so the first run after adding the pipeline built nothing and had to be
  started by hand.
- **A zone's app is `Degraded` for up to a minute after each rollout.** Argo CD's check for an autoscaler fails while
  it has no CPU figures for the new pods (`cpu: <unknown>`, P2's "did not receive metrics"). After the docs commit
  (84ce48e, bot commit b9620b8) the blog app and the root app were `Degraded`, and `Healthy` again 45 s later; the site
  answered throughout (`/docs/shipping` 200, `pnpm smoke` 20 of 20).

## P2: Kubernetes on kind (2026-12-08)

Setup: kind 0.33.0 (one node, Kubernetes 1.37.0) on Docker Desktop, Helm 4.3.3, Envoy Gateway v1.10.0, metrics-server
chart 3.14.0 (v0.9.0). `deploy/kind/up.sh` from nothing: 156 s, most of it pulling the node and Envoy images. Run again
on the running cluster: 29 s, no error, `pnpm smoke` passes. Traffic came from `pnpm load` (4 clients) on the same Mac,
through localhost:8081.

### Deployed

- Envoy Gateway's proxy, two shell pods in `mfe-shell`, two blog pods in `mfe-blog`, all ready. Gateway `mfe-lite`
  `Programmed=True`; HTTPRoutes `shell` and `blog` `Accepted=True`, `ResolvedRefs=True`.
- `kind load docker-image` worked with Docker Desktop's containerd image store; no registry needed.
- `pnpm test`: 15 tests pass, including the check that `deploy/platform/routes.yaml` is what `routes.json` generates.

### Checks

- `pnpm smoke http://localhost:8081`: 20 of 20, the same routing table and page checks as P0 and P1 (status and
  `x-mfe-zone` for 11 paths, the shadow root with both posts, the blog's files only under `/_zones/blog/_next`, the
  federated entry and exposed chunk).
- In the browser: the fragment in an open shadow root with 2 posts; manifest, entry and chunk 200; button
  `data-store="shell"`; three clicks take the button, the shell's panel, the header and `localStorage` to 3; no console
  errors.

| Who calls | blog Service | shell Service |
|---|---|---|
| a shell pod (`mfe-shell`) | 200 | timeout |
| a blog pod (`mfe-blog`) | timeout | timeout |
| a new pod in `default` | timeout | timeout |

- Pod Security: a bare `kubectl run` in `mfe-blog` is refused (`violates PodSecurity "restricted:latest"`); the chart's
  pods are admitted.
- An HTTPRoute for `/blog` from the unlabelled `default` namespace: `Accepted=False`, `NotAllowedByListeners`; `/blog`
  still reaches the blog.

### Failure and change under load

| What happened | Requests | Result |
|---|---|---|
| Both zones rolled to a new image (`helm upgrade --set image.tag=v2`), blog then shell, 8 s each | 76,843 in 75 s, about 1,000/s | All 200. `/horizontal` never fell back. `/healthz` reports `v2` |
| Every blog pod force-deleted (4 pods) | 24,006 in 25 s | `/` and `/horizontal` all 200, no fallback. The blog's paths answered 503 from 5.1 s to 5.6 s (395 requests) |
| Blog scaled to 0 at 5 s, back to 2 at 20 s | 19,327 in 30 s | `/horizontal` all 200, 334 with the fragment's fallback. The blog's paths kept answering 200 until 10.2 s, then 503 until 21.8 s; 2 of them hit the client's 10 s timeout |

- Autoscaling: under this load the shell's pods used about 370m CPU each against a 100m request, and both autoscalers
  went from 2 to 4 pods (the maximum) within about 16 s of the load starting.

### Findings

- **Envoy keeps using terminating pods when no ready pod is left.** After the blog was scaled to 0, its paths kept
  answering 200 for the 5 s of `preStop` sleep and failed only when the servers exited. During a rollout, when ready
  pods exist, no request failed.
- **The shell's direct calls to the blog survived the rollout.** A keep-alive connection to a Service is pinned to one
  pod, so a fragment fetch could have hit a pod as it exited; with 5 s of `preStop`, none fell back.
- **A zone's own pods cannot call its Service.** The policy admits only the gateway and the namespaces a zone lists;
  nothing needs more.
- **A rebuilt image under the same tag does not roll.** After a docs change, `up.sh` loaded a new `blog:local` and
  `helm upgrade` made revision 4, but the blog's pods stayed the same and served the old page until
  `kubectl rollout restart`. The CI phase tags each image with its commit.
- **The autoscalers log "did not receive metrics"** for a minute after a rollout, until the new pods have been
  measured. They keep their size meanwhile.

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
