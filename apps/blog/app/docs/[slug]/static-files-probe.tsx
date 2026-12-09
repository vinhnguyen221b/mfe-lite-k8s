"use client";

import { useEffect, useState } from "react";

type Row = { file: string; status: number; server: string | null };

// The shared stylesheet has no table styles; these few stay with the one table that needs them.
const table = { width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" } as const;
const cell = { textAlign: "left", padding: "0.35rem 0.5rem", borderBottom: "1px solid var(--line)" } as const;

// The static files this page has loaded, asked for again: who answers each one? Through a cluster's gateway the object
// store does, and says so in its Server header; a zone's Next.js server sends no Server header at all. On a pull
// request's preview, or in Compose, the zone answers itself.
export function StaticFilesProbe() {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    const files = [
      ...new Set(
        performance
          .getEntriesByType("resource")
          .map((entry) => new URL(entry.name))
          .filter((url) => url.origin === location.origin && /\/_next\/static\/|\/_remotes\/[^/]+\/static\//.test(url.pathname))
          .map((url) => url.pathname),
      ),
    ].slice(0, 8);
    Promise.all(
      files.map(async (file): Promise<Row> => {
        const res = await fetch(file, { method: "HEAD", cache: "no-store" });
        return { file, status: res.status, server: res.headers.get("server") };
      }),
    ).then(setRows, () => setRows([]));
  }, []);

  return (
    <figure className="figure" data-probe="static-files">
      <table style={table}>
        <thead>
          <tr>
            <th scope="col" style={cell}>
              File this page loaded
            </th>
            <th scope="col" style={cell}>
              Status
            </th>
            <th scope="col" style={cell}>
              Answered by
            </th>
          </tr>
        </thead>
        <tbody>
          {rows === null && (
            <tr>
              <td colSpan={3} style={cell}>
                Asking…
              </td>
            </tr>
          )}
          {rows?.length === 0 && (
            <tr>
              <td colSpan={3} style={cell}>
                No static files to ask about.
              </td>
            </tr>
          )}
          {rows?.map((row) => (
            <tr key={row.file}>
              <td style={cell}>
                <code title={row.file}>{row.file.replace(/^(.*\/static\/).*\//, "$1…/")}</code>
              </td>
              <td style={cell}>{row.status}</td>
              <td style={cell}>{row.server ? `object store (${row.server})` : "the zone itself"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption>
        This page&apos;s files, asked for again from your browser just now. On the main site the object store answers; on a
        preview, the preview&apos;s own zone does.
      </figcaption>
    </figure>
  );
}
