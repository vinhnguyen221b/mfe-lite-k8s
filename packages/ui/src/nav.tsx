"use client";

// Header navigation. ZoneLink reads packages/routing/routes.json: inside a zone a link behaves like next/link,
// across zones it becomes a full navigation.
import { usePathname } from "next/navigation";
import type { Zone } from "./zone-badge";
import { ZoneLink } from "./zone-link";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/blog", label: "Blog" },
  { href: "/docs", label: "Docs" },
  { href: "/horizontal", label: "Horizontal" },
];

function isCurrent(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

export function Nav({ zone }: { zone: Zone }) {
  const pathname = usePathname() ?? "";
  return (
    <nav className="nav" aria-label="Main">
      {NAV.map((item) => (
        <ZoneLink
          key={item.href}
          zone={zone}
          href={item.href}
          aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
        >
          {item.label}
        </ZoneLink>
      ))}
    </nav>
  );
}
