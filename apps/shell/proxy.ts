// Shell proxy (Next.js 16 "proxy" = middleware). One job: stamp every page the shell serves with x-mfe-zone: shell.
// The gateway sends the blog's paths to the blog, so this proxy never sees them; the exclusions below keep it that way
// if someone runs the shell without the gateway. __tests__/routing.test.ts checks them against routes.json.
import { NextResponse } from "next/server";

export function proxy() {
  const response = NextResponse.next();
  response.headers.set("x-mfe-zone", "shell");
  return response;
}

export const config = {
  matcher: [
    // The shell's own pages. Exclude framework assets and every prefix routes.json gives to the blog.
    "/((?!_next/|_zones/|_remotes/|favicon.ico|blog/|blog$|docs/|docs$|fragments/|fragments$).*)",
  ],
};
