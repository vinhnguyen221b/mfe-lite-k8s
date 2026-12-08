import { Suspense } from "react";
import { LikesMeter } from "@mfe-lite/ui/likes";
import { FederatedSlot } from "./federated-slot";
import { FragmentSlot } from "./fragment-slot";

export const metadata = { title: "Horizontal" };

// Rendered per request, so a blog deployment shows up on the next page load without rebuilding the shell.
// Two ways to embed the blog: an HTML fragment fetched by the shell's server, and a federated module loaded by the
// browser.
export const dynamic = "force-dynamic";

export default function Horizontal() {
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Horizontal split</span>
        <h1>One page, two deployments</h1>
        <p className="lead">
          The <strong>shell</strong> renders this page. The two dashed frames are filled by the <strong>blog</strong>,
          which deploys on its own: the first as HTML the shell&apos;s server fetches, the second as code the browser
          loads with Module Federation.
        </p>
      </header>

      <ul className="legend" aria-label="Legend">
        <li>
          <span className="swatch" data-zone="shell" aria-hidden="true" /> Rendered by the shell
        </li>
        <li>
          <span className="swatch" data-zone="blog" aria-hidden="true" /> Embedded from the blog
        </li>
      </ul>

      <div className="board">
        <Suspense
          fallback={
            <section className="slot" data-from="blog" data-kind="fragment">
              <div className="slot-note">Loading Latest posts…</div>
            </section>
          }
        >
          <FragmentSlot path="/fragments/latest-posts" label="Latest posts" />
        </Suspense>

        <div className="pair">
          <FederatedSlot />
          <div className="wire" aria-hidden="true">
            <span>one React context</span>
          </div>
          <section className="shell-panel" aria-labelledby="shared-count">
            <span className="tag">shell</span>
            <h2 id="shared-count">Shared like count</h2>
            <LikesMeter />
            <p className="small muted">
              Rendered by the shell. It reads the same React context the blog&apos;s button writes into, like the ♥ in
              the header.
            </p>
          </section>
        </div>

        <section aria-labelledby="travel">
          <h2 id="travel" className="section-title">
            How the count travels
          </h2>
          <ol className="flow grid grid-3">
            <li className="card">
              <span className="tag">blog · button</span>
              <p>
                Like calls <code>like()</code> from <code>LikesContext</code>. The blog&apos;s remote lists{" "}
                <code>@mfe-lite/ui/likes-context</code> as <code>shared</code> and brings no copy, so its import is the
                shell&apos;s module.
              </p>
            </li>
            <li className="card">
              <span className="tag">shell · provider</span>
              <p>
                The shell&apos;s <code>LikesProvider</code>, in its layout, updates its state. The panel and the ♥ in the
                header re-render.
              </p>
            </li>
            <li className="card">
              <span className="tag">browser · saved</span>
              <p>
                The provider saves the count, so a reload or a blog page starts from it. A count for every visitor would
                need a server store.
              </p>
            </li>
          </ol>
        </section>
      </div>
    </>
  );
}
