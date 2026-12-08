import { POSTS } from "@/lib-posts";

// An HTML fragment: a piece of a page as plain HTML over HTTP. The shell's server fetches it at request time and
// puts it in a shadow root, so the stylesheet it links styles only the fragment. No JavaScript, no shared runtime:
// the contract is the URL, the markup, and the page's CSS custom properties, which reach into the shadow root.
function escape(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function GET() {
  const items = POSTS.map(
    (p) => `<li><a href="/blog/${escape(p.slug)}">${escape(p.title)}</a><p>${escape(p.body)}</p></li>`,
  ).join("");
  // Links are plain <a>: /blog is the blog zone, so from the shell's page a click is a full navigation.
  const html =
    `<link rel="stylesheet" href="/fragments/latest-posts.css">` +
    `<section class="remote" data-remote="latest-posts">` +
    `<div class="remote-head"><h2>Latest posts</h2>` +
    `<span class="badge" data-zone="blog"><span class="dot" aria-hidden="true"></span>served by: blog</span></div>` +
    `<ul class="posts">${items}</ul>` +
    `<a href="/blog">All posts →</a>` +
    `</section>`;
  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
