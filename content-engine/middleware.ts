import { NextRequest, NextResponse } from "next/server";

// Lightweight ADMIN_PASSWORD-gated stub for /admin/*.
// Future tasks may replace this with NextAuth. Public routes are unaffected.
const COOKIE = "ce_admin";

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (!pathname.startsWith("/admin")) return NextResponse.next();

  const password = process.env.ADMIN_PASSWORD;
  if (!password) return NextResponse.next();

  const provided = req.cookies.get(COOKIE)?.value;
  if (provided === password) return NextResponse.next();

  const headerAuth = req.headers.get("authorization");
  if (headerAuth === `Bearer ${password}`) return NextResponse.next();

  return new NextResponse("Unauthorized", { status: 401 });
}

export const config = {
  matcher: ["/admin/:path*"],
};
