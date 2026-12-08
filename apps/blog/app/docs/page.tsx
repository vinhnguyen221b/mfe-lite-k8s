import Link from "next/link";
import { DOCS, type Doc } from "@/lib-posts";

export const metadata = { title: "Docs" };

// /docs is owned by the blog zone: the gateway routes it here and the shell never sees these requests.
function Articles({ docs, start }: { docs: Doc[]; start: number }) {
  return (
    <ul className="index" style={{ counterReset: `idx ${start}` }}>
      {docs.map((d) => (
        <li key={d.slug}>
          <Link href={`/docs/${d.slug}`}>
            <strong>{d.title}</strong>
            <span>{d.summary}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function Docs() {
  const theory = DOCS.filter((d) => d.part === "theory");
  const example = DOCS.filter((d) => d.part === "example");
  return (
    <>
      <header className="page-head">
        <span className="eyebrow">Vertical split · blog zone</span>
        <h1>Docs</h1>
        <p className="lead">
          Theory first, then the example. The theory explains the two ways to split a frontend, vertical and horizontal,
          with a made-up online store. The example is this site, which runs the same two apps without a hosting platform:
          a gateway in front, and plain Next.js behind it.
        </p>
      </header>
      <h2 className="section-title">Theory</h2>
      <Articles docs={theory} start={0} />
      <h2 className="section-title">The example: this site</h2>
      <p>
        It shows four things. The first three split the site by path (vertical); the fourth puts both apps on one page
        (horizontal).
      </p>
      <ol className="spec grid grid-2">
        <li className="card">
          <strong>One domain</strong>
          <span>A gateway in front of two independently built Next.js apps.</span>
        </li>
        <li className="card">
          <strong>Independent builds</strong>
          <span>Each app builds and runs on its own; with the blog stopped, the shell&apos;s pages still answer.</span>
        </li>
        <li className="card">
          <strong>One routing file</strong>
          <span>
            <code>packages/routing/routes.json</code> lists the prefixes the blog owns (<code>/blog</code>,{" "}
            <code>/docs</code>, <code>/fragments</code> and its asset prefixes); the shell answers everything else.
          </span>
        </li>
        <li className="card">
          <strong>One page, two deployments</strong>
          <span>
            The shell&apos;s <a href="/horizontal">/horizontal</a> page embeds an HTML fragment and a federated module that
            this blog app builds. A Like pressed in the federated one also updates the ♥ count in the shell&apos;s header.
          </span>
        </li>
      </ol>
      <Articles docs={example} start={theory.length} />
      <p className="card muted small">
        This page is served by the <strong>blog</strong> app: the gateway sends <code>/docs</code> here directly, so the
        shell&apos;s proxy never runs for it.
      </p>
    </>
  );
}
