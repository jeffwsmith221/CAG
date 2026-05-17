import { NextRequest, NextResponse } from "next/server";

// Lightweight ADMIN_PASSWORD-gated stub for /admin/*.
// Future tasks may replace this with NextAuth. Public routes are unaffected.
const COOKIE = "ce_admin";

const PROTECTED_API_PREFIXES = ["/api/workflows"];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdmin = pathname.startsWith("/admin");
  const isProtectedApi = PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p));
  if (!isAdmin && !isProtectedApi) return NextResponse.next();

  const password = process.env.ADMIN_PASSWORD;
  if (!password) return NextResponse.next();

  const provided = req.cookies.get(COOKIE)?.value;
  if (provided === password) return NextResponse.next();

  const headerAuth = req.headers.get("authorization");
  if (headerAuth === `Bearer ${password}`) return NextResponse.next();

  if (isProtectedApi) {
    return NextResponse.json(
      { success: false, data: null, error: { code: "unauthorized", message: "Unauthorized" } },
      { status: 401 },
    );
  }
  return new NextResponse("Unauthorized", { status: 401 });
}

export const config = {
  matcher: ["/admin/:path*", "/api/workflows/:path*", "/api/workflows"],
};
