import { ShadowFragment } from "./shadow-fragment";

// Where the shell's server reaches the blog. In a cluster this is the blog's Service (http://blog.<namespace>.svc...),
// so the request never leaves the cluster and needs no CORS. Read per request, never baked into the build.
function blogUrl() {
  return process.env.BLOG_INTERNAL_URL ?? "http://127.0.0.1:3001";
}

async function fetchFragment(path: string): Promise<string | null> {
  try {
    const response = await fetch(new URL(path, blogUrl()), {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    return response.ok ? await response.text() : null;
  } catch {
    return null; // down, slow or unreachable: the slot shows its fallback and the page still answers
  }
}

// A server-rendered slot: the shell fetches the blog's HTML while it renders the page, so the fragment is in the
// HTML the browser receives. A failure costs this slot, never the page.
export async function FragmentSlot({ path, label }: { path: string; label: string }) {
  const html = await fetchFragment(path);
  return (
    <section className="slot" data-from="blog" data-kind="fragment" aria-label={`${label}, an HTML fragment from the blog`}>
      <span className="tag">
        blog · fragment · <code>{path}</code>
      </span>
      {html === null ? (
        <div className="slot-note" data-slot-failed={label}>
          {label} is unavailable right now. The rest of this page is unaffected.
        </div>
      ) : (
        <ShadowFragment name={label} html={html} />
      )}
    </section>
  );
}
