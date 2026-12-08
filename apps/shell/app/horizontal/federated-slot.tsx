"use client";

import dynamic from "next/dynamic";
import { SlotBoundary } from "./slot-boundary";
import { loadRemoteComponent } from "./federation";

function Loading() {
  return <div className="slot-note">Loading Reactions…</div>;
}

// Client only (ssr: false): the server sends the "Loading" note, then the browser fetches the blog's manifest and
// code and renders the component in this React tree. That is the price of this approach: no server-rendered HTML
// for the component. If the blog is down the import rejects and SlotBoundary shows the fallback.
const Reactions = dynamic(() => loadRemoteComponent("blog/Reactions"), { ssr: false, loading: Loading });

export function FederatedSlot() {
  return (
    <section className="slot" data-from="blog" data-kind="federated" aria-label="Reactions, a federated module from the blog">
      <span className="tag">
        blog · module federation · <code>blog/Reactions</code>
      </span>
      <SlotBoundary label="Reactions">
        <Reactions />
      </SlotBoundary>
    </section>
  );
}
