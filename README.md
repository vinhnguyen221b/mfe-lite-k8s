# MFE Lite without Vercel

A microfrontends demo with no hosting platform in the loop: two Next.js apps, a shell and a blog, behind one gateway,
composed by path (vertical) and on one page (horizontal). It is a port of [MFE Lite](https://github.com/vinhnguyen221b/mfe-lite),
which ran on Vercel Microfrontends and `remote-components`. This version drops both, so it can run in containers on
Kubernetes, on AWS, Azure or anywhere else.

**Status: P4, static files and previews.** The site runs with Node, as containers under Docker Compose, or on a local
kind cluster behind Envoy Gateway, where Argo CD deploys the images GitHub Actions built for the zones each commit
changed. Every release's static files stay in object storage, so a deploy never breaks a page that is already open,
and each labelled pull request runs as a preview of its own. A cloud comes in a later phase ([roadmap](#roadmap)). The recorded checks are in [EVIDENCE.md](EVIDENCE.md).

A guide in Vietnamese, with a diagram for every part, is in [docs/](docs/README.md).

| Piece | Package | Role |
|---|---|---|
| `apps/shell` | `@mfe-lite/shell` | Default zone: `/`, `/horizontal` and every path nobody claims |
| `apps/blog` | `@mfe-lite/blog` | Child zone: `/blog`, `/docs`, the HTML fragments under `/fragments`, the federated modules under `/_remotes/blog` |
| `packages/routing` | `@mfe-lite/routing` | `routes.json`, the one routing table; the router built from it; the dev gateway |
| `packages/ui` | `@mfe-lite/ui` | Shared header, `ZoneLink`, badges, the likes context |
| `compose.yaml` | | The gateway and both zones as containers |
| `deploy/` | | One Helm chart for every zone, the Gateway and its generated routes, per-environment values, the Argo CD apps, the kind cluster |
| `.github/workflows/ci.yaml` | | Checks every change; on `main`, builds the affected zones, publishes their images and commits the new tags; for a pull request, publishes the images its preview runs |
| `scripts/` | | `smoke.mts` (routing and page checks), `load.mts` (traffic during a change) and `skew.mts` (do the files open pages use survive a deploy?), for any of the above; `affected-zones.mts` and `set-image.mts`, used by CI |

## What replaced what

| On Vercel | Here |
|---|---|
| The microfrontends routing layer, reading `microfrontends.json` | `packages/routing/routes.json`, read by the dev gateway locally and turned into Gateway API routes for Envoy Gateway in a cluster |
| `withMicrofrontends`, a hashed asset prefix (`/vc-ap-<hash>`) | `assetPrefix: "/_zones/blog"`, the Next.js multi-zones pattern |
| `Link` and `PrefetchCrossZoneLinks` from `@vercel/microfrontends` | `ZoneLink`: `next/link` inside a zone, a plain `<a>` across zones |
| The microfrontends local proxy on :3024 | The dev gateway on :3024, plain Node, no dependencies |
| `remote-components`: the host fetches a remote's HTML and hydrates its JavaScript | Two mechanisms: an **HTML fragment** for the server-rendered card, **Module Federation 2** for the interactive one |
| Platform variables such as `VERCEL_PROJECT_PRODUCTION_URL` | Our own settings: `BLOG_INTERNAL_URL`, `ZONE_<NAME>_URL` |
| Vercel builds each project and runs it for us | One image per zone, built from that zone's own `Dockerfile`, plus one for the gateway |
| A deployment per project on every push, instant rollback | CI builds only the zones a commit changes; Argo CD deploys what `deploy/envs` names; a revert rolls back |
| Skew protection: an open page keeps getting its own deployment's files | Every release's hashed static files in object storage, served by the gateway |
| A preview deployment for every branch | A preview per labelled pull request, at `http://pr-<number>.localhost:8081` on kind |

## Run it

```bash
pnpm install
pnpm dev     # shell :3000, blog :3001, dev gateway :3024
```

A step-by-step guide to every way of running it, in Vietnamese, is in [docs/10-chay-local.md](docs/10-chay-local.md).

Open http://localhost:3024, not the app ports. Every page says which zone rendered it, in the header badge and in the
`x-mfe-zone` response header:

```bash
curl -sI localhost:3024/      | grep x-mfe-zone   # shell
curl -sI localhost:3024/docs  | grep x-mfe-zone   # blog
```

Production builds behind the same gateway:

```bash
pnpm build
pnpm --dir apps/blog exec next start -p 3101
BLOG_INTERNAL_URL=http://127.0.0.1:3101 pnpm --dir apps/shell exec next start -p 3100
ZONE_SHELL_URL=http://127.0.0.1:3100 ZONE_BLOG_URL=http://127.0.0.1:3101 pnpm gateway
```

In containers, with Docker:

```bash
docker compose up --build --wait   # gateway on :8080, the zones behind it
```

Open http://localhost:8080. See [Containers](#containers) for what is in the images.

On a local Kubernetes cluster, with Docker, [kind](https://kind.sigs.k8s.io), kubectl and Helm:

```bash
deploy/kind/up.sh     # cluster, Envoy Gateway, Argo CD, which deploys the store and both zones; then open http://localhost:8081
pnpm smoke http://localhost:8081
deploy/kind/down.sh
```

The cluster runs what `main` names in `deploy/envs/kind`: the public images CI published, pulled from GitHub's
container registry. A change reaches it by a commit, not from your working tree; Compose is the way to run uncommitted
code in containers. A fork points `repoURL` in `deploy/argocd` at itself. While the cluster runs, every open pull request
labelled `preview` runs too, at `http://pr-<number>.localhost:8081`.

See [Kubernetes](#kubernetes) for how it is put together, [Shipping a zone](#shipping-a-zone) for the pipeline and
[Static files and previews](#static-files-and-previews) for deploys that keep open pages working.

`pnpm test` runs the routing contract and shared-likes tests; `pnpm typecheck` and `pnpm build` cover the rest.

## Vertical: one table, one gateway

```json
{
  "defaultZone": "shell",
  "zones": {
    "shell": { "local": 3000 },
    "blog": { "local": 3001, "pathPrefixes": ["/blog", "/docs", "/fragments", "/_zones/blog", "/_remotes/blog"] }
  }
}
```

- A prefix matches whole path segments, like `PathPrefix` in the Kubernetes Gateway API: `/blog` matches `/blog/hello`,
  never `/blogroll`. Overlapping prefixes are rejected when the table loads.
- The gateway decides before any app code runs. Each zone's `proxy.ts` only stamps `x-mfe-zone`.
- The blog's framework files live under `/_zones/blog/_next/...`, so they never collide with the shell's `/_next/...`.
- `ZoneLink` reads the same table, so a link into the other zone is a full page load and a link inside a zone stays a
  client-side navigation.

## Horizontal: one page, two deployments

```mermaid
flowchart LR
  B[Browser] -->|GET /horizontal| G[Gateway]
  G --> S[shell renders /horizontal]
  S -->|"server fetch /fragments/latest-posts<br/>(BLOG_INTERNAL_URL)"| BL[blog]
  BL -->|HTML| S
  S -->|one HTML page| B
  B -->|"/_remotes/blog/mf-manifest.json<br/>remoteEntry + chunk"| G
  G --> BL
```

- **Latest posts, an HTML fragment.** The blog answers `GET /fragments/latest-posts` with plain HTML and a link to its
  own stylesheet. The shell's server fetches it per request (1.5 s timeout) and wraps it in
  `<template shadowrootmode="open">`: the fragment is in the first HTML, needs no JavaScript, and its CSS and the page's
  CSS stay apart. Custom properties (colours, fonts) still reach it.
- **Reactions, a federated module.** The blog builds a Module Federation remote with Rsbuild
  (`apps/blog/rsbuild.config.mts`), apart from its Next.js build, into `public/_remotes/blog/`. The shell runs the
  federation runtime in the browser, with no bundler plugin (Next.js still builds it with Turbopack), and renders
  `blog/Reactions` inside its own React tree.
- **Shared modules.** The remote declares `react`, `react/jsx-runtime` and `@mfe-lite/ui/likes-context` as shared with
  `import: false`: it ships no copy and always takes the shell's. So a Like in the blog's button updates the ♥ count in
  the shell's header at once. Build the remote with `MF_SHARE_LIKES=0` and the button is disconnected, as expected.
- **Failure.** With the blog stopped, `/horizontal` still answers 200: the fragment slot falls back on the server and the
  federated slot falls back in the browser, behind an error boundary.

What it costs, compared with `remote-components`:

- The federated component renders only in the browser; the first HTML holds a "Loading" note in its place.
- The remote's entry, which carries its own copy of the federation runtime, is about 34 KB gzipped; the button itself is under 1 KB.
- The federated card lives in the shell's DOM and uses the shell's copy of the shared stylesheet. Only the fragment is
  isolated in a shadow root.
- After a client-side navigation React inserts the fragment with `innerHTML`, which does not build a declarative shadow
  root. `ShadowFragment` builds it in an effect.

## Shared state

The like count lives in a React context in `packages/ui/src/likes/context.tsx`. Each zone's layout renders a
`LikesProvider`; on `/horizontal` the blog's federated button uses the shell's provider through the shared module.
Between pages the count is saved in `localStorage` (both zones are one origin), so it is per browser. A count for every
visitor would need a server store behind an API the blog owns.

## Containers

Each zone has its own `Dockerfile` in its own folder (`apps/shell`, `apps/blog`), so the team that owns a zone owns
how it is built; the gateway's is in `packages/routing`. All of them build from the repository root.

| Stage | What happens |
|---|---|
| prune | `turbo prune --docker` keeps the zone and the workspace packages it imports, split into manifests and sources |
| build | `pnpm install` from the manifests alone, so the layer is reused until a dependency changes; then the sources and `next build` with `NEXT_OUTPUT=standalone`. The blog's build runs Rsbuild first, so its federated module and fragment stylesheet go into the image |
| run | The Node base (`node:24-alpine`, pinned by digest), the standalone server and its static files. npm, corepack and yarn deleted; runs as `node` |

| Image | Size (compressed) | Over the base |
|---|---|---|
| `mfe-lite-k8s/shell` | 75 MB | 13 MB |
| `mfe-lite-k8s/blog` | 75 MB | 13 MB |
| `mfe-lite-k8s/gateway` | 62 MB | 28 KB, three files |

- **Settings are read at run time**, so one image serves every environment: `BLOG_INTERNAL_URL` (where the shell
  fetches the fragment, `http://blog:3001` in Compose), `ZONE_<NAME>_URL` for the gateway, `PORT`. `APP_VERSION` is
  a build argument that `/healthz` reports.
- **Health.** Each zone answers `GET /healthz` from its own process, without calling the other zone, so one zone's
  outage cannot fail the other's check. Probes call it on the container's port; through the gateway `/healthz` is the
  shell's, like any path. The gateway's own check only asks whether it accepts connections.
- **Hardening.** Compose runs every container as a non-root user on a read-only filesystem, with no Linux capabilities
  and `no-new-privileges`; Next.js gets in-memory space for `.next/cache` and `/tmp`. The Kubernetes security context
  will ask for the same.
- **Stopping.** The Next.js servers exit on `SIGTERM` at once; the gateway stops taking connections and lets requests in
  flight finish.
- **Scan.** Grype finds no critical vulnerabilities. The high ones are in Alpine's busybox, with no fix published yet;
  deleting npm took out the 28 findings in its bundled dependencies.

## Kubernetes

```mermaid
flowchart LR
  B[Browser] -->|:8081| E["Envoy (Gateway mfe-lite)<br/>envoy-gateway-system"]
  E -->|"HTTPRoute shell: /"| S["shell pods<br/>mfe-shell"]
  E -->|"HTTPRoute blog: /blog, /docs, …"| BL["blog pods<br/>mfe-blog"]
  S -->|"fragment: blog.mfe-blog.svc"| BL
```

- **Routes come from the table.** `pnpm routes:k8s` writes `deploy/platform/routes.yaml` from `routes.json`: one
  HTTPRoute per zone, in the zone's namespace. A Gateway API `PathPrefix` matches whole segments and the longest match
  wins, the router's own rule, so the shell's route is `/`. A test fails when the file and the table disagree.
- **One chart for every zone.** `deploy/charts/mfe-app` renders a Deployment, Service, HorizontalPodAutoscaler,
  PodDisruptionBudget and NetworkPolicy from a values file per zone (`deploy/envs/kind/shell.yaml`, `blog.yaml`).
  Rolling updates add a pod before removing one; probes call `/healthz`; a pod keeps serving for 5 s after it is told
  to stop, so the gateway drops it first.
- **Namespaces and policies.** Each zone has a namespace that enforces the `restricted` Pod Security Standard, and only
  namespaces labelled `mfe-lite/routes` may attach routes to the Gateway. Only Envoy reaches a zone's pods; the blog also
  admits `mfe-shell`, whose server fetches the fragment.
- **Per environment.** The chart, the routes and the Gateway are the same everywhere. An environment brings its values
  files and an `EnvoyProxy` saying how Envoy is exposed: on kind, NodePort 30080, published on localhost:8081.

On kind (details in [EVIDENCE.md](EVIDENCE.md)):

- `pnpm smoke` passes all 20 checks, and the shared like count works on `/horizontal` as before.
- Rolling both zones to a new image under about 1,000 requests a second: no 5xx, no fragment fallback.
- With every blog pod deleted, or the blog scaled to zero, `/horizontal` keeps answering 200 with its fallbacks; the
  blog's own paths answer 503 until its pods are back.
- Under that load the autoscalers took both zones from 2 to 4 pods.

## Shipping a zone

```mermaid
flowchart LR
  P[push to main] --> C["check<br/>tests, chart, affected zones"]
  C --> I["image<br/>each zone × amd64, arm64"]
  I --> U["publish<br/>ghcr.io/…/zone:commit"]
  U --> D["deploy<br/>commit the tag to deploy/envs/kind"]
  D -.->|Argo CD follows main| K["cluster<br/>only that zone rolls"]
```

- **Only what changed.** `scripts/affected-zones.mts` asks Turborepo which packages differ from the commit before the
  push; a zone is affected when its package is on the list, directly or through `packages/ui` or `packages/routing`.
  Docs, `deploy/`, `scripts/` and the workflow affect no zone; the lockfile and `routes.json` affect every zone. To
  build zones anyway, start the workflow by hand with `zones=shell,blog`.
- **One tag for both platforms.** Each zone is built for amd64 and arm64 on native runners, pushed by digest, and joined
  under the commit SHA. Pull requests build the same images and push nothing.
- **Git is the release.** The `deploy` job writes the tag into `deploy/envs/kind/<zone>.yaml` and commits it.
  `deploy/argocd/root.yaml` is the one app applied by hand; it creates `platform` (namespaces, Gateway), one app per
  zone (the shared chart and that zone's values file) and `routes`, synced last because Argo CD counts a route whose
  service is missing as degraded.
- **Rollback is a revert.** Reverting a deploy commit touches only `deploy/envs`, which CI ignores, so nothing is
  rebuilt and Argo CD rolls the zone back to an image that is still in the registry.
- **Races.** Runs on `main` are never cancelled, so no push goes unbuilt. Two deploy jobs that finish together retry
  against the latest `main`, and `scripts/set-image.mts` never moves a zone's tag back to an older commit.

On kind (details in [EVIDENCE.md](EVIDENCE.md)):

- A commit that only added a blog post built only the blog, for both platforms, and committed only `blog.yaml`. The
  blog rolled; the shell kept its pods and its ReplicaSet; `/horizontal` showed the new post.
- Push to new pods took about four minutes: two in CI, up to two more until Argo CD polled the repository. A cluster
  GitHub can reach would get a webhook instead.
- Reverting the deploy commit under about 1,700 requests a second: no failed request, no CI run, and Kubernetes reused
  the blog's previous ReplicaSet. Two `/horizontal` responses used the fragment's fallback.

## Static files and previews

```mermaid
flowchart LR
  B[Browser] -->|:8081| E[Envoy]
  E -->|"/_next/static, /_zones/blog/_next/static,<br/>/_remotes/blog/static"| O["object store<br/>mfe-static"]
  E -->|everything else| Z["zone pods"]
  J["upload Job<br/>before a zone's pods change"] -->|"the new image's files"| O
```

- **Every release's files stay.** Each zone names its static prefixes in `routes.json`; every file under them has a
  content hash in its name. Before Argo CD changes a zone's pods, a PreSync Job
  (`deploy/charts/mfe-app/templates/static-files-job.yaml`) copies those directories out of the new image and uploads
  them with rclone, next to what is there, as `public, max-age=31536000, immutable`, and records the release's list of
  files.
- **The gateway serves them.** `pnpm routes:k8s` also writes the HTTPRoute `static-files`, one rule per static prefix,
  to the store. The longest prefix wins, so the store answers `/_zones/blog/_next/static/…` and the blog the rest of
  `/_zones/blog`. Envoy compresses the store's files (`deploy/platform/route-policies.yaml`). `mf-manifest.json` has no
  hash and stays with the zone; the remote entries it named before stay in the store.
- **Pruning.** A daily CronJob (`deploy/platform/static-files.yaml`) deletes files no kept release names. It keeps the
  newest three releases of each zone and every release of the last seven days, and never touches a file uploaded in the
  last day.
- **The store.** On kind, SeaweedFS in the cluster (`deploy/envs/kind/object-store.yaml`), with a key `up.sh`
  generates. A cloud would use S3 or Azure Blob Storage and give the upload Job its rights by workload identity.
- **A new release in an open page.** When a client-side navigation reaches a server of another build, Next.js loads
  that page in full rather than mixing releases. Files the old page still asks for meanwhile come from the store.
- **Previews.** For a pull request from a branch of this repository, CI pushes an image of every zone tagged with the
  head commit (built if the pull request changes the zone, else tagged from the image `main` runs) and labels the pull
  request `preview`. The ApplicationSet in `deploy/argocd/apps/previews.yaml` asks GitHub every two minutes, without a
  token, for open pull requests with that label, and runs each in namespace `pr-<number>`: `deploy/charts/preview` (the
  namespace, and routes generated from `routes.json` for host `pr-<number>.localhost` only) and each zone with
  `deploy/envs/preview` on top of its kind values. A preview serves its own static files and uploads nothing. Closing
  or merging the pull request deletes it.

On kind (details in [EVIDENCE.md](EVIDENCE.md)):

- Before: rolling the blog under about 1,900 requests a second failed about 190 static-file requests per rollout, and
  afterwards 3 of the 22 files the previous release's pages named were gone.
- With the store: the same rollout under about 2,200 requests a second answered all 172,798 static-file requests with
  200, and every file of the previous release still answered.
- A pull request that added a docs article ran as a preview 80 seconds after CI labelled it, with the blog built and
  the shell's image tagged from `main`. The article answered on `pr-1.localhost` and not on `localhost`.
  Merging it deleted the preview's namespace and shipped the blog in about three minutes, under five minutes of load
  at about 2,200 requests a second: 584,595 static files, no failure.
- A page opened before that rollout loaded the next page in full when a link was clicked after it; within one release,
  links stayed client-side.

## Roadmap

| Phase | Scope |
|---|---|
| **P0** (done) | Local spike: routing table, dev gateway, `ZoneLink`, asset prefix, HTML fragment, Module Federation with a shared context |
| **P1** (done) | Docker: one image per zone (`output: "standalone"`) and one for the gateway, Compose with health checks and a read-only filesystem |
| **P2** (done) | Kubernetes on kind: one Helm chart for every zone, Envoy Gateway with routes generated from `routes.json`, network policies |
| **P3** (done) | CI/CD and GitOps: GitHub Actions builds only the affected zones for amd64 and arm64 and commits their tags; Argo CD deploys each zone on its own; a revert rolls back |
| **P4** (done) | Static files in object storage, so a deploy keeps every recent release's files; a preview per pull request |
| P5 | AWS (EKS) and Azure (AKS) with OpenTofu; only the infrastructure layer differs |
| P6 | Observability and docs |

A remote on another domain, which the Vercel version shows, is not ported yet.

## License

[MIT](LICENSE)
