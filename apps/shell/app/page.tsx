import Link from "next/link";
import { ROUTES } from "@mfe-lite/routing";

const BLOG_PREFIXES = ROUTES.zones.blog.pathPrefixes ?? [];

export default function Home() {
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Microfrontends without a platform · research demo</span>
        <h1>One gateway, two deployments</h1>
        <p className="lead">
          This page comes from the <strong>shell</strong> app. <a href="/blog">/blog</a> and <a href="/docs">/docs</a>{" "}
          come from the <strong>blog</strong> app. A gateway in front of both sends each path to the app that owns it,
          so the visitor sees one origin. Two plain Next.js apps, no hosting platform in the loop.
        </p>
      </header>

      <section aria-label="Routing" className="card">
        <span className="tag">packages/routing/routes.json</span>
        <div className="route-map" style={{ marginTop: "1rem" }}>
          <div className="route-domain">gateway</div>
          <div className="route-split" aria-hidden="true" />
          <div className="zones">
            <div className="zone" data-zone="shell">
              <h3>
                <span className="badge" data-zone="shell">
                  <span className="dot" aria-hidden="true" />
                  shell
                </span>
              </h3>
              <ul className="paths" aria-label="Paths the shell answers">
                <li>/</li>
                <li>/horizontal</li>
                <li>everything else</li>
              </ul>
            </div>
            <div className="zone" data-zone="blog">
              <h3>
                <span className="badge" data-zone="blog">
                  <span className="dot" aria-hidden="true" />
                  blog
                </span>
              </h3>
              <ul className="paths" aria-label="Paths the blog answers">
                {BLOG_PREFIXES.map((prefix) => (
                  <li key={prefix}>{prefix}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <p className="muted small">
          The badge in the header names the app that rendered the page. With curl, the <code>x-mfe-zone</code> response
          header says the same.
        </p>
      </section>

      <h2 className="section-title">Two ways to split</h2>
      <div className="grid grid-2">
        <a href="/blog" className="card link-card">
          <span className="tag">Vertical</span>
          <h3>Whole pages</h3>
          <p>Each path belongs to one app. /blog and /docs are pages of the blog app.</p>
          <span className="go">Open /blog →</span>
        </a>
        <Link href="/horizontal" className="card link-card">
          <span className="tag">Horizontal</span>
          <h3>One page, both apps</h3>
          <p>
            A shell page with an HTML fragment and a federated module from the blog, and one shared ♥ count.
          </p>
          <span className="go">Open /horizontal →</span>
        </Link>
      </div>
    </>
  );
}
