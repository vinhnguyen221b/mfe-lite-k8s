// Blog proxy (Next.js 16 "proxy" = middleware): stamps every page this zone serves with x-mfe-zone: blog.
// Only the paths this zone owns are matched; the gateway never sends it the shell's "/".
import { NextResponse } from "next/server";

export function proxy() {
  const response = NextResponse.next();
  response.headers.set("x-mfe-zone", "blog");
  return response;
}

export const config = {
  matcher: ["/blog", "/blog/:path*", "/docs", "/docs/:path*", "/fragments", "/fragments/:path*"],
};
