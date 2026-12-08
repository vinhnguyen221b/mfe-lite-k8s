import Link from "next/link";

// Only reachable on the blog app's own port. Through the gateway, "/" belongs to the shell.
export default function BlogRoot() {
  return (
    <header className="page-head">
      <span className="eyebrow">Blog zone</span>
      <h1>The blog app</h1>
      <p className="lead">
        This app serves <Link href="/blog">/blog</Link>, <Link href="/docs">/docs</Link>, the HTML fragments under{" "}
        <code>/fragments</code> and the federated modules under <code>/_remotes/blog</code>. Open the gateway to see
        them composed with the shell.
      </p>
    </header>
  );
}
