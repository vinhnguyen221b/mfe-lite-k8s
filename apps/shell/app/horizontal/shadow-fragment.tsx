"use client";

import { useLayoutEffect, useRef } from "react";

// Puts a fragment's HTML in an open shadow root, so the fragment's stylesheet and the page's stylesheet stay apart.
//
// On the server it renders <template shadowrootmode="open">, which the browser's HTML parser turns into a shadow root:
// the fragment is in the first paint, and the host <div> is left with no children. In the browser it renders the same
// empty <div>, so hydration matches and keeps that shadow root. React's client rendering could not build one anyway:
// innerHTML leaves such a template inert. So after a client-side navigation, or when the HTML changes, the effect
// builds or refills the shadow root itself.
export function ShadowFragment({ name, html }: { name: string; html: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const applied = useRef<string | null>(null);

  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    if (applied.current === null && host.shadowRoot) {
      applied.current = html; // built by the parser from the server HTML
      return;
    }
    if (applied.current === html) return;
    host.querySelector(":scope > template")?.remove(); // a browser without declarative shadow DOM left it inert
    (host.shadowRoot ?? host.attachShadow({ mode: "open" })).innerHTML = html;
    applied.current = html;
  }, [html]);

  const serverHtml = typeof window === "undefined" ? `<template shadowrootmode="open">${html}</template>` : undefined;
  return (
    <div
      ref={ref}
      data-fragment={name}
      suppressHydrationWarning
      dangerouslySetInnerHTML={serverHtml === undefined ? undefined : { __html: serverHtml }}
    />
  );
}
