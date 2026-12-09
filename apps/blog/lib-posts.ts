export const POSTS = [
  {
    slug: "one-zone-at-a-time",
    title: "One zone at a time",
    body: "This post shipped on its own: CI built only the blog, and Argo CD rolled only the blog.",
  },
  { slug: "hello-world", title: "Hello, world", body: "First post from the blog zone." },
  { slug: "why-microfrontends", title: "Why microfrontends", body: "Teams ship on their own schedule behind one domain." },
];

// Docs content. Text between backticks renders as inline code.
export type Block =
  | { p: string }
  | { h: string }
  | { code: string }
  | { list: string[] }
  | { figure: "likes-same-page" | "likes-between-pages"; caption: string }
  | { probe: "static-files" };

// Theory uses a made-up online store; the example articles are about this site itself.
export type Doc = {
  slug: string;
  part: "theory" | "example";
  title: string;
  summary: string;
  blocks: Block[];
  seeAlso?: { href: string; label: string }[];
};

export const DOCS: Doc[] = [
  {
    slug: "two-splits",
    part: "theory",
    title: "Two ways to split a frontend",
    summary: "Vertical and horizontal in theory, with an online store as the example: how each is composed, what the apps share, whom it fits, and how to choose.",
    blocks: [
      {
        p: "Three questions describe any way of splitting a frontend between teams: where it is composed, what the apps share at run time, and whom it fits. This page answers them for both splits, before any of this site's own code.",
      },
      {
        p: "The example here is made up, and typical: an online store at `acme.com`. One team builds the site (the home page and the content pages) as an app called `web`. Another team builds the shopping pages as an app called `shop`.",
      },
      { h: "Vertical: every page has one owner" },
      {
        list: [
          "Composed in front of the apps. A router picks one app for each request, by path, and that app returns the whole document. The router is a gateway: a reverse proxy, a CDN's path rules, or a Kubernetes Gateway. One table lists which app owns which paths.",
          "Shared at run time: only the domain, so cookies and browser storage. Code is shared at build time, through packages. Memory is not shared at all.",
          "The boundary is a navigation: a link into the other app is a full page load.",
          "It fits teams that own whole sections of a site: marketing, docs, a dashboard, checkout.",
        ],
      },
      {
        p: "In the store: `/shop` and `/cart` belong to `shop`, and every other path belongs to `web`. A click from the home page to `/shop` loads a new document from another deployment; a click from `/shop` to `/shop/shoes` stays inside one app. The visitor sees `acme.com` the whole time.",
      },
      { h: "Without a platform: a gateway, a default app, child apps" },
      {
        list: [
          "Each app is built and deployed on its own: its own image, its own releases, its own rollbacks.",
          "The default app answers every path that no other app claims. In the store that is `web`.",
          "A child app answers only the path prefixes the table gives it. In the store that is `shop`.",
          "The gateway decides before any app code runs, so an app's middleware never sees another app's paths.",
          "Two apps built with the same framework would both serve files under one path, such as `/_next/` for Next.js. Each child app therefore gets an asset prefix of its own, and the table gives that prefix to the child too.",
        ],
      },
      { h: "Horizontal: one page, several owners" },
      {
        list: [
          "Composed inside the page. A host page leaves slots, and another app fills each slot and deploys it on its own.",
          "Shared at run time: one document. With code loaded into the page, also one runtime: React, plus every module both apps agree to share, and that list is a contract between two deployments.",
          "The boundary is inside the page: nothing reloads, but every slot needs a fallback for when the other app is down.",
          "It fits a piece that sits on other teams' pages and must change without their redeploy: a header for many apps, a cart, recommendations.",
        ],
      },
      {
        p: "In the store: the home page belongs to `web`, but its cart button and its \"Featured products\" row are built and deployed by `shop`. When the shop team changes the cart button, the home page shows the new one on the next request, and `web` does not redeploy.",
      },
      { h: "Two ways to fill a slot" },
      {
        list: [
          "An HTML fragment: the host's server fetches a piece of HTML from the other app while it renders the page. It arrives in the first HTML, needs no shared runtime, and any server can produce it. It carries no interactivity of its own.",
          "A federated module: the browser loads the other app's code at run time and renders it in the host's React tree, with the modules both sides share. It can be interactive and share state on the page, but it renders only in the browser.",
        ],
      },
      {
        p: "In the store: the \"Featured products\" row is a fragment, since it is HTML and links. The cart button is a federated module, since it reacts to clicks and updates the mini cart beside it.",
      },
      { h: "Three ways to share a piece of UI" },
      {
        list: [
          "A workspace package shares source code at build time. A change goes live when every app that uses it redeploys, and it costs nothing at run time. In the store: buttons, the header, a price formatter.",
          "A vertical zone shares a domain, routed by path. A change goes live when that zone deploys, and the cost is a full page load at the zone's edge. In the store: `/shop` and `/checkout`.",
          "A remote component shares a page, and with a federated module its runtime. A change goes live when the remote deploys, while the hosts stay as they are. The cost is more moving parts and two running apps that depend on each other. In the store: the cart button on every page.",
        ],
      },
      {
        p: "Rule of thumb: take the first of the three that gives the independence you need. Start vertical, share code through workspace packages, and reach for horizontal only when a piece must update without redeploying the pages that show it.",
      },
      { h: "The same ideas on this site" },
      {
        p: "This site checks the theory. Its shell plays the part of `web`, and this blog app plays the part of `shop`.",
      },
      {
        list: [
          "Vertical: `/blog` and `/docs` belong to the blog, and every other path belongs to the shell. See \"Routing\".",
          "Horizontal: the shell's `/horizontal` page holds an HTML fragment and a federated module, both from the blog. See \"One page, two deployments\".",
          "A workspace package: `packages/ui`, with the header, `ZoneLink` and the badges.",
        ],
      },
    ],
  },
  {
    slug: "state",
    part: "theory",
    title: "Where shared state can live",
    summary: "Five places to keep a value that two apps share, how far each one reaches, and five cases from an online store.",
    blocks: [
      {
        p: "Take the online store from \"Two ways to split a frontend\": `web` owns the home page and `shop` owns `/shop` and `/cart`. A visitor adds shoes to the cart on a shop page, then goes back to the home page. Where does the cart count in the header come from? A move between two zones is a full page load, and a page load discards everything in memory. So the first question about any value two apps share is where it is kept.",
      },
      { h: "Five places" },
      {
        list: [
          "Memory (React state, context, module variables): it ends with the page, and the next page starts empty. Good for live UI on one page.",
          "The URL (path and query): it travels with every link, and every zone's server and client can read it. Good for filters, selection and deep links. It is public, so nothing sensitive goes there.",
          "Browser storage (`localStorage`, IndexedDB): all zones are one origin, so they read the same keys, but only client code can. Good for preferences and drafts.",
          "A cookie on the shared domain: the browser sends it with every request, so every zone's server can read it and render the right HTML the first time. Good for a session, a language, a theme.",
          "A server (an API in front of a database): any zone, any device, any visitor. The source of truth.",
        ],
      },
      {
        p: "Between zones, memory never crosses. On one page, two apps can share memory too, but only through a module both load as one copy. Browser storage and cookies stay in the browser that wrote them; only a server reaches another visitor.",
      },
      { h: "Five cases" },
      { p: "For each case ask two questions: where does the truth live, and how does each app get it?" },
      {
        list: [
          "Who is signed in to the store: a session cookie on the shared domain. Every zone checks the session itself, through one shared auth package, because each app's middleware sees only its own paths.",
          "The cart count in the header: a server API that the shop team owns. Each zone's header calls the API; `web` never reads the shop's database.",
          "Theme, language, consent: a cookie. Each zone's server reads it and renders the right HTML the first time. Kept only in `localStorage`, the page would flash.",
          "Filters, search, the selected item: the URL, as in `/shop?size=42`. Links carry it between zones, the Back button works, and there is nothing to synchronise.",
          "Two widgets on one page that react to each other, such as an Add to cart button and the mini cart beside it: memory, as one shared context or a browser event. Both apps load one copy of the module, or agree on the event's name and payload.",
        ],
      },
      {
        p: "The sign-in case follows Vercel's microfrontends documentation, and holds for any gateway. The other four are common practice, not something this demo tests: this site has no sign-in and no server store. It implements the last case with a Like button instead of a cart, described in \"Sharing state between zones\".",
      },
      { h: "Three things to avoid" },
      {
        list: [
          "`localStorage` as the main channel between apps: a server cannot read it, and nothing says who owns a key.",
          "One global store that every app reads and writes: it ties the apps' releases together again.",
          "One zone reading another team's database: the owning team's API is the boundary.",
        ],
      },
      {
        p: "The rule behind every case: decide where the truth lives first, then how each page gets a copy.",
      },
    ],
  },
  {
    slug: "getting-started",
    part: "example",
    title: "Getting started",
    summary: "Run both zones behind the dev gateway and check which zone answered.",
    blocks: [
      {
        p: "This site is a pnpm + Turborepo monorepo with two Next.js apps, `apps/shell` (the default zone) and `apps/blog` (a child zone), and two packages: `packages/routing` (the routing table and the dev gateway) and `packages/ui` (the header both apps share).",
      },
      { code: "pnpm install\npnpm dev   # shell :3000, blog :3001, dev gateway :3024" },
      {
        p: "Open http://localhost:3024, not the app ports. The dev gateway reads `packages/routing/routes.json` and sends each request to the zone that owns its path, as the cluster's gateway does in production.",
      },
      { h: "Which zone answered?" },
      {
        p: "Every page carries `x-mfe-zone: shell` or `x-mfe-zone: blog`, set by that zone's `proxy.ts`. The badge in the header shows the same fact in the browser.",
      },
      {
        code: [
          "curl -sI localhost:3024/      | grep x-mfe-zone   # shell",
          "curl -sI localhost:3024/blog  | grep x-mfe-zone   # blog",
          "curl -sI localhost:3024/docs  | grep x-mfe-zone   # blog",
        ].join("\n"),
      },
      { h: "Production builds" },
      {
        code: [
          "pnpm build",
          "pnpm --dir apps/blog exec next start -p 3101",
          "BLOG_INTERNAL_URL=http://127.0.0.1:3101 pnpm --dir apps/shell exec next start -p 3100",
          "ZONE_SHELL_URL=http://127.0.0.1:3100 ZONE_BLOG_URL=http://127.0.0.1:3101 pnpm gateway",
        ].join("\n"),
      },
      { h: "In containers" },
      {
        p: "With Docker, the gateway and both zones run as containers, the gateway on port 8080. The Containers article says what is in the images.",
      },
      { code: "docker compose up --build --wait" },
      { h: "Tests" },
      {
        p: "`pnpm test` runs the routing contract tests in `apps/shell/__tests__/routing.test.ts` and the shared-likes tests in `apps/shell/__tests__/likes.test.ts`. `pnpm typecheck` and `pnpm build` cover the rest.",
      },
    ],
  },
  {
    slug: "routing",
    part: "example",
    title: "Routing",
    summary: "One table, one gateway, and the two rules that keep the apps' links and files apart.",
    blocks: [
      {
        p: "`packages/routing/routes.json` is the only routing table. The shell is the default zone and owns every path nobody else claims. The blog claims five prefixes:",
      },
      {
        code: [
          '"blog": {',
          '  "local": 3001,',
          '  "pathPrefixes": ["/blog", "/docs", "/fragments", "/_zones/blog", "/_remotes/blog"]',
          "}",
        ].join("\n"),
      },
      {
        list: [
          "A prefix matches whole path segments, like `PathPrefix` in the Kubernetes Gateway API: `/blog` matches `/blog` and `/blog/hello-world`, never `/blogroll`.",
          "The table is checked when it loads: prefixes may not overlap, and the default zone lists none.",
          "The dev gateway, `packages/routing/scripts/dev-gateway.ts`, applies it locally: plain Node, no dependencies. In a cluster the same table becomes the gateway's routes.",
        ],
      },
      { h: "Links across zones" },
      {
        p: "`ZoneLink` in `packages/ui` reads the same table. A link to a path in the current zone renders `next/link`, a client-side navigation. A link to a path in the other zone renders a plain `<a>`: a full page load, because `next/link` would ask the current zone for a page it does not have.",
      },
      { h: "Assets across zones" },
      {
        p: "Both apps are Next.js apps, so both would serve their files under `/_next/`. The blog sets `assetPrefix: \"/_zones/blog\"`, and the table gives that prefix to the blog:",
      },
      {
        code: [
          "/_next/static/...             # shell (default zone)",
          "/_zones/blog/_next/static/... # blog",
          "/_remotes/blog/...            # the blog's federated modules",
        ].join("\n"),
      },
      { h: "Rules for the shell's matcher" },
      {
        list: [
          "The shell's `proxy.ts` only stamps `x-mfe-zone: shell`; it makes no routing decision.",
          "Its matcher skips `_next/` and every prefix the table gives to the blog, so the shell never answers for the blog even without the gateway in front.",
        ],
      },
      {
        p: "The routing tests check the table, sample paths on both sides, and the shell's matcher against every blog prefix.",
      },
    ],
  },
  {
    slug: "horizontal",
    part: "example",
    title: "One page, two deployments",
    summary: "How the shell's /horizontal page embeds an HTML fragment and a federated module, both built and deployed by the blog.",
    blocks: [
      {
        p: "Routing splits the site by path: each page comes from one app. The shell's `/horizontal` page puts both apps on one page: its own text, plus two pieces from this blog app, embedded in two different ways.",
      },
      { h: "Latest posts: an HTML fragment" },
      {
        list: [
          "The blog answers `GET /fragments/latest-posts` with plain HTML and a link to its own stylesheet.",
          "The shell's server fetches it while it renders the page, from `BLOG_INTERNAL_URL`. In a cluster that is the blog's internal address, so the request never leaves the cluster.",
          "The shell puts the HTML in an open shadow root (`<template shadowrootmode=\"open\">`): the fragment's stylesheet styles only the fragment, and the page's stylesheet does not reach it. Colours and fonts still arrive as CSS custom properties.",
          "It is in the HTML the browser receives, and needs no JavaScript.",
        ],
      },
      {
        p: "One catch: only the browser's HTML parser turns that template into a shadow root. After a client-side navigation React inserts the HTML with `innerHTML`, which leaves the template inert, so a small client component builds the shadow root itself.",
      },
      { h: "Reactions: a federated module" },
      {
        list: [
          "The blog builds a Module Federation remote with Rsbuild, apart from its Next.js build. It exposes `./Reactions` and writes `mf-manifest.json` to `/_remotes/blog/`.",
          "The shell runs the federation runtime in the browser, without a bundler plugin: Next.js still builds the shell with Turbopack. It loads `blog/Reactions` and renders it in its own React tree.",
          "The remote takes React and `@mfe-lite/ui/likes-context` from the shell and ships no copy of either (`import: false`), so its Like button writes into the shell's context. See \"Sharing state between zones\".",
        ],
      },
      {
        code: [
          "// apps/blog/rsbuild.config.mts",
          "pluginModuleFederation({",
          '  name: "blog",',
          '  exposes: { "./Reactions": "./remote/reactions-card.tsx" },',
          "  shared: {",
          "    react: fromHost,",
          '    "react/jsx-runtime": fromHost,',
          '    "@mfe-lite/ui/likes-context": fromHost,',
          "  },",
          "})",
        ].join("\n"),
      },
      { h: "Failure" },
      {
        p: "The page is rendered per request. If the blog is down, the fragment's fetch fails or times out and that slot shows a fallback; the federated module fails to load and an error boundary shows a fallback. The page itself still answers.",
      },
      { h: "What it costs" },
      {
        list: [
          "The federated module renders only in the browser: the first HTML holds a \"Loading\" note in its place.",
          "The browser loads the remote's entry, which carries its own copy of the federation runtime (about 34 KB gzipped), plus a chunk of under 1 KB for the button itself.",
          "The federated card lives in the shell's DOM and uses the shell's copy of the shared stylesheet: no style isolation for it.",
          "React is a contract: the remote runs on whatever React the shell renders with.",
        ],
      },
    ],
    seeAlso: [{ href: "/horizontal", label: "The /horizontal page" }],
  },
  {
    slug: "shared-state",
    part: "example",
    title: "Sharing state between zones",
    summary: "How a Like in the blog's federated button writes into a React context that the shell owns, and how the count survives page loads.",
    blocks: [
      {
        p: "This is the site's own case of shared state: two widgets on one page, built by two apps.",
      },
      {
        p: "Press Like in the blog's card on `/horizontal` and the ♥ count in the header and the shell's panel follow. The header and the panel are rendered by the shell; the button is built by this blog app. All three read one React context, held by the shell.",
      },
      { h: "One module, shared" },
      {
        list: [
          "The blog's remote lists `@mfe-lite/ui/likes-context` as shared with `import: false`, so it bundles no copy of it.",
          "The shell's federation runtime provides its own copy of that module, the one its layout's `LikesProvider` comes from. On `/horizontal` the blog's import is therefore the shell's live module, and the button finds the shell's provider.",
          "Each zone's root layout renders a `LikesProvider`. On a blog page like this one, the button is part of the blog's own Next.js build and uses the blog's provider.",
        ],
      },
      {
        code: [
          "// apps/shell/app/horizontal/federation.ts",
          "createInstance({",
          '  name: "shell",',
          '  remotes: [{ name: "blog", entry: "/_remotes/blog/mf-manifest.json" }],',
          "  shared: {",
          "    react: { version: React.version, lib: () => React, shareConfig: singleton },",
          '    "@mfe-lite/ui/likes-context": { version: "0.0.0", lib: () => LikesContext, shareConfig: singleton },',
          "  },",
          "});",
        ].join("\n"),
      },
      {
        figure: "likes-same-page",
        caption: "On the same page, the blog's button writes into the shell's provider. Nothing is stored or sent.",
      },
      {
        p: "Build the remote with `MF_SHARE_LIKES=0` and it bundles its own copy of the context: the button then finds no provider and stays disabled. `apps/shell/__tests__/likes.test.ts` checks the same rule without a browser: from the same copy of the module a consumer connects, from two separate copies it gets `like: null`.",
      },
      { h: "Between pages" },
      {
        p: "Moving between a shell page and a blog page, or reloading, is a full page load: a new React tree and a new provider. The provider saves the count in `localStorage` under `mfe-lite:likes` and loads it when it mounts. Both zones are served from one origin, so they read the same key, and the browser's `storage` event updates other tabs.",
      },
      {
        figure: "likes-between-pages",
        caption: "Across pages, the two apps never talk to each other. They read and write the same key.",
      },
      { h: "Limits" },
      {
        list: [
          "The count is per browser: a count shared by every visitor would need a server store, behind an API the blog owns.",
          "The shared module is an API between two deployments: the blog's button runs against the shell's build of it. Change `count`, `like` and `owner` so both the old and the new side keep working.",
          "If the blog is down, `/horizontal` shows a fallback in place of the button, and the shell's header and panel keep the saved count.",
        ],
      },
    ],
  },
  {
    slug: "without-vercel",
    part: "example",
    title: "What changed without Vercel",
    summary: "Which part of the Vercel version each piece replaces, and what is still to build.",
    blocks: [
      {
        p: "This site is a port of a microfrontends demo that ran on Vercel. The apps, the pages and the shared package are the same; the platform pieces are not.",
      },
      {
        list: [
          "Vercel's routing layer and `microfrontends.json` became `packages/routing/routes.json` and a gateway in front of the apps: the dev gateway locally, a cluster's gateway later.",
          "The hashed asset prefix that `@vercel/microfrontends` gave the blog became a fixed `assetPrefix`, `/_zones/blog`.",
          "The microfrontends `Link` became `ZoneLink`, which reads the same table.",
          "`remote-components` became two mechanisms: an HTML fragment for the server-rendered card, and Module Federation for the interactive one.",
          "Environment variables the platform set, such as the production URL, became settings of our own, such as `BLOG_INTERNAL_URL`.",
          "The platform's build and runtime became one container image per zone, built from that zone's own Dockerfile.",
          "The platform's routing layer, in a cluster, became Envoy Gateway with routes generated from `routes.json`.",
          "The platform's build and deploy on every push became GitHub Actions, which builds only the zones a commit changes, and Argo CD, which deploys what the repository names.",
          "The platform's skew protection became object storage that keeps every release's static files, and its preview deployments became an Argo CD ApplicationSet that runs each labelled pull request at an address of its own.",
        ],
      },
      { h: "Not built yet" },
      {
        list: ["A remote on another domain."],
      },
    ],
  },
  {
    slug: "containers",
    part: "example",
    title: "Containers",
    summary: "One image per zone, one for the gateway, and Compose to run them the way a cluster will.",
    blocks: [
      {
        p: "Each zone is built into its own image from the `Dockerfile` in its own folder, so the team that owns a zone also owns how it ships. The gateway gets an image too. Compose runs the three on one network and publishes only the gateway, as a cluster will.",
      },
      { code: "docker compose up --build --wait\n# then open http://localhost:8080" },
      { h: "How a zone's image is built" },
      {
        list: [
          "`turbo prune` cuts the workspace down to the zone and the packages it imports, then splits it into package manifests and sources. Installing from the manifests alone means that layer is reused until a dependency changes.",
          "The image build sets `NEXT_OUTPUT=standalone`, and `next build` emits a self-contained server with only the files it uses, about 40 MB. Local builds leave it off.",
          "The blog's build runs Rsbuild first, so its federated module and the fragment's stylesheet are in the image. The module the shell loads always comes from the same release as the server that serves it.",
          "The last stage keeps the Node base, pinned by digest, the server and its static files. npm, corepack and yarn are deleted, and the process runs as the `node` user.",
        ],
      },
      { h: "Settings at run time" },
      {
        list: [
          "`BLOG_INTERNAL_URL` tells the shell where to fetch the blog's fragment: `http://blog:3001` inside Compose. It is read when the page renders, so the same image runs in every environment.",
          "`ZONE_<NAME>_URL` points the gateway at each zone.",
          "`APP_VERSION`, a build argument, is what `/healthz` reports.",
        ],
      },
      { h: "Health and hardening" },
      {
        list: [
          "Each zone answers `/healthz` from its own process and never calls the other zone, so one zone's outage cannot fail the other's check. Probes call it on the container's port; through the gateway, `/healthz` is the shell's like any other path.",
          "The gateway's check only asks whether it accepts connections. A zone that is down is that zone's problem: the gateway answers 502 for its paths and keeps serving the rest.",
          "Every container runs as a non-root user on a read-only filesystem, with no Linux capabilities. Next.js gets in-memory space for `.next/cache` and `/tmp`.",
        ],
      },
      { h: "Try a failure" },
      {
        code: [
          "docker compose stop blog",
          "curl -s -o /dev/null -w '%{http_code}\\n' localhost:8080/horizontal   # 200, with fallbacks",
          "curl -s -o /dev/null -w '%{http_code}\\n' localhost:8080/blog         # 502 from the gateway",
          "docker compose start blog",
        ].join("\n"),
      },
      {
        p: "When the blog is back, `/horizontal` shows its fragment and button again without restarting the shell or the gateway.",
      },
    ],
  },
  {
    slug: "kubernetes",
    part: "example",
    title: "Kubernetes",
    summary: "One chart for every zone, routes generated from the same table, and Envoy as the gateway.",
    blocks: [
      {
        p: "On Kubernetes, the dev gateway's job goes to an implementation of the Gateway API, Envoy Gateway here. Each zone is one Helm release of the same chart, in a namespace of its own. Locally it all runs on a kind cluster.",
      },
      { code: "deploy/kind/up.sh\n# then open http://localhost:8081" },
      {
        p: "The script installs Envoy Gateway and Argo CD, and Argo CD deploys the rest from the repository: see Shipping one zone.",
      },
      { h: "Routes come from routes.json" },
      {
        p: "`pnpm routes:k8s` turns `packages/routing/routes.json` into one HTTPRoute per zone, in `deploy/platform/routes.yaml`. A Gateway API `PathPrefix` matches whole path segments and the longest match wins, which is the rule the router follows, so the shell's route is `/` and only catches what the blog does not claim. A test fails when the committed file and the table disagree.",
      },
      { h: "One chart for every zone" },
      {
        list: [
          "A rolling update starts a new pod and waits for it to be ready before it stops an old one, so capacity never drops.",
          "Readiness, liveness and startup probes all call `/healthz`, which never calls another zone.",
          "Before a pod stops, it keeps serving for a few seconds, long enough for the gateway to stop sending it requests.",
          "An autoscaler on CPU, a disruption budget, and a network policy that admits only the gateway's Envoy pods and the namespaces a zone lists.",
          "Pods meet the restricted Pod Security Standard: a non-root user, a read-only filesystem, no Linux capabilities. Next.js writes only to in-memory volumes.",
        ],
      },
      { h: "Who may call whom" },
      {
        p: "The shell and the blog run in `mfe-shell` and `mfe-blog`. Only Envoy reaches the shell. The blog also admits `mfe-shell`, because the shell's server fetches the blog's fragment directly at `http://blog.mfe-blog.svc.cluster.local`. A pod anywhere else cannot open a connection to either.",
      },
      { h: "Per environment" },
      {
        p: "The chart, the routes and the Gateway are the same everywhere. An environment brings a values file per zone and the way Envoy is exposed: on kind a fixed NodePort that `deploy/kind/cluster.yaml` publishes on port 8081, on a cloud a load balancer.",
      },
      { h: "What the local cluster showed" },
      {
        list: [
          "Rolling both zones to a new image under about a thousand requests a second gave no errors, and `/horizontal` never fell back.",
          "With every blog pod deleted, or the blog scaled to zero, `/horizontal` kept answering 200 with its fallbacks, while the blog's own paths answered 503 until its pods were back.",
          "Under the same load the autoscalers took both zones from two pods to four.",
        ],
      },
      { code: "pnpm smoke http://localhost:8081      # routing and page checks\npnpm load http://localhost:8081 60 4   # traffic while you change something" },
    ],
  },
  {
    slug: "shipping",
    part: "example",
    title: "Shipping one zone",
    summary: "CI builds only the zones a commit changes, Argo CD deploys what the repository names, and a revert rolls back.",
    blocks: [
      {
        p: "Each zone ships on its own: a change to the blog builds and deploys the blog, and the shell keeps running the release it has. Two tools share the work. GitHub Actions turns a commit into images. Argo CD, inside the cluster, makes the cluster match the repository.",
      },
      { h: "From a commit to images" },
      {
        list: [
          "Turborepo compares the push with the commit before it and lists the packages whose files changed, directly or through a workspace package they use. A zone is affected when its package is on the list. Docs, `deploy/` and the scripts affect no zone; the lockfile and `routes.json` affect every zone.",
          "Each affected zone is built from its own `Dockerfile` for amd64 and arm64, each on a runner of that architecture, so nothing is emulated. The two builds are joined under one tag: the commit it was built from.",
          "Pull requests run the same checks and builds. For a branch of this repository the images are pushed too, for the pull request's preview (see Static files and previews).",
        ],
      },
      { h: "From images to the cluster" },
      {
        list: [
          "The last job writes the new tag into `deploy/envs/kind/<zone>.yaml` and commits it. That file is the zone's release: what it names is what runs.",
          "Argo CD follows `main`. A root app creates the others from `deploy/argocd/apps`: the platform (namespaces and the Gateway), one app per zone (the shared chart with that zone's values file), and the routes. When one zone's file changes, only that zone's app has anything to apply.",
          "The routes are synced last. Argo CD reports a route as degraded while the service it points to is missing, so synced with the platform, before the zones, they would hold the zones back forever.",
        ],
      },
      { h: "Rolling back" },
      {
        p: "To roll a zone back, revert the commit that changed its tag. The revert touches only `deploy/envs`, which CI ignores, so nothing is rebuilt: the previous image is still in the registry, and Kubernetes even reuses the previous ReplicaSet. Reverting the revert rolls forward the same way.",
      },
      { code: "git revert <the deploy commit>\ngit push" },
      { h: "What the local cluster showed" },
      {
        list: [
          "A commit that added a blog post built only the blog's images and changed only `blog.yaml`. The blog rolled to the new release; the shell kept its pods and its ReplicaSet, and `/horizontal`, a shell page, showed the new post once the blog's pods were ready.",
          "From push to new pods took a little over four minutes: about two in CI, then up to two more until Argo CD noticed the commit. It checks the repository every minute or so; a cluster that GitHub can reach would get a webhook instead.",
          "Reverting that deploy commit under about 1,700 requests a second rolled the blog back with no failed request. Two `/horizontal` responses in four minutes used the fragment's fallback.",
          "Guards: a run on `main` is never cancelled by a later one, which would leave its zones unbuilt; two pipelines that finish together retry against the latest `main`; and a zone's tag never moves back to an older commit.",
        ],
      },
    ],
  },
  {
    slug: "static-files",
    part: "example",
    title: "Static files and previews",
    summary: "Every release's static files stay in object storage, so a page that is already open keeps working after a deploy. Each pull request can run at an address of its own.",
    blocks: [
      {
        p: "A page keeps asking for files after it has loaded: the JavaScript for a route it moves to, the Module Federation remote behind the Like button. Their names change with every build. Once the pods that held the old files are gone, a page that was already open asks for names nothing serves any more.",
      },
      { h: "What went wrong before" },
      {
        list: [
          "During a rolling update, pods of both releases sit behind the same route, so a request for a file of one release can reach a pod of the other and get a 404. Under load on kind, each rollout of the blog failed about 190 static-file requests, all within six seconds.",
          "After the rollout, the previous release's changed files were gone: 3 of the 22 files the pages named, among them the remote's entry and the chunk behind the Like button.",
          "Pages themselves never failed: HTML always comes from a ready pod.",
        ],
      },
      { h: "Files that outlive their release" },
      {
        list: [
          "Each zone lists its static prefixes in `routes.json`: the shell `/_next/static`, the blog `/_zones/blog/_next/static` and `/_remotes/blog/static`. Every name under them carries a hash of its content, so a name always means the same bytes.",
          "Before Argo CD changes a zone's pods, a Job copies those directories out of the new image and uploads them to a bucket, next to what is already there, with `Cache-Control: public, max-age=31536000, immutable`.",
          "The gateway sends the static prefixes to the store and everything else to the zone. The longest matching prefix wins, so the static routes take precedence over the zone's own. Envoy compresses what the store returns, with Brotli or gzip.",
          "The federated manifest, `mf-manifest.json`, has no hash and stays with the zone. It names the newest remote entry; the entries it named before stay in the store.",
          "A daily job deletes the files no recent release names. It keeps the newest three releases of each zone and every release of the last seven days, and never touches a file uploaded in the last day.",
        ],
      },
      {
        p: "On kind the store is SeaweedFS, inside the cluster, with a key `deploy/kind/up.sh` makes. On a cloud it would be S3 or Azure Blob Storage, and the upload Job would get its rights from the cloud's workload identity rather than a key.",
      },
      { probe: "static-files" },
      { h: "Previews" },
      {
        list: [
          "For a pull request, CI pushes an image of every zone tagged with its head commit: it builds the zones the pull request changes and tags the images main runs for the rest. Then it labels the pull request `preview`.",
          "An Argo CD ApplicationSet asks GitHub for open pull requests with that label and runs each one in a namespace `pr-<number>`: one pod per zone, and routes that answer only for the host `pr-<number>.localhost`.",
          "Browsers, curl and Node send every `*.localhost` name to the local machine, so a preview is at `http://pr-<number>.localhost:8081`, through the main site's gateway, with no DNS to set up.",
          "A preview serves its own static files and uploads nothing, so it never adds to the store the main site reads from.",
          "A new commit moves the preview to it. Closing or merging the pull request deletes the preview and its namespace.",
          "A pull request from a fork is built but gets no images and no preview: the label would run its code in the cluster.",
        ],
      },
      { h: "What the local cluster showed" },
      {
        list: [
          "With the files in the store, the same rollout under about 2,200 requests a second answered all 172,798 static-file requests with 200, and every file of the previous release still answered 200 afterwards.",
          "This article arrived as a pull request. CI built the blog, tagged the shell's image from main and labelled the pull request; 80 seconds later its preview was running, and the article answered on `pr-1.localhost` but not on `localhost`.",
          "Merging it deleted the preview and shipped the blog in about three minutes, under five minutes of load at about 2,200 requests a second: 584,595 static-file requests, none failed.",
          "A tab opened before that rollout loaded the next page in full when a link was clicked after it: Next.js saw a server of another build and did not mix releases. Within one release, links stayed client-side.",
          "Compressed, the 22 files the pages name weigh 532 kB with Brotli and 580 kB with gzip, against 1.46 MB without.",
        ],
      },
      { code: "node scripts/skew.mts save http://localhost:8081 before.json   # the files open pages use now\n# ...deploy a zone...\nnode scripts/skew.mts check http://localhost:8081 before.json  # are they all still there?" },
    ],
  },
];
