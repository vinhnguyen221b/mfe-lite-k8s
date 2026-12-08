// A link that knows the routing table. A path in the current zone gets next/link, so the move is a client-side
// navigation. A path in another zone gets a plain <a>: the browser loads a new document, and the gateway sends that
// request to the app that owns the path. next/link there would ask the current zone for a page it does not have.
import NextLink from "next/link";
import type { ComponentProps } from "react";
import { zoneFor } from "@mfe-lite/routing";

type ZoneLinkProps = Omit<ComponentProps<"a">, "href"> & {
  href: string;
  /** The zone rendering this link. */
  zone: string;
};

export function ZoneLink({ href, zone, ...rest }: ZoneLinkProps) {
  const internal = href.startsWith("/") && !href.startsWith("//");
  const path = href.split(/[?#]/)[0];
  if (internal && zoneFor(path) === zone) return <NextLink href={href} {...rest} />;
  return <a href={href} {...rest} />;
}
