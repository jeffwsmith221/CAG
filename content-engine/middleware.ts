import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, verifySession } from "@/lib/admin-session";
import { ADMIN_PASSWORD as HARDCODED_PASSWORD } from "@/lib/admin-credentials";

// ADMIN_PASSWORD cookie-gated middleware for /admin and write-capable APIs.
// Public routes (root site, static assets) are unaffected.
const COOKIE = ADMIN_COOKIE;

const PROTECTED_API_PREFIXES = [
  "/api/workflows",
  "/api/content",
  "/api/templates",
  "/api/render",
  "/api/social",
];

// /admin/login is the only admin path that is NOT protected — it's how you
// get IN. Same for the login endpoint itself.
const PUBLIC_ADMIN_PATHS = ["/admin/login"];
const PUBLIC_API_PATHS = ["/api/admin/auth/login", "/api/admin/auth/logout"];

function isPublicAdmin(pathname: string) {
  return PUBLIC_ADMIN_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}
function isPublicApi(pathname: string) {
  return PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isAdmin = pathname.startsWith("/admin");
  const isProtectedApi = PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p));

  if (!isAdmin && !isProtectedApi) return NextResponse.next();
  if (isAdmin && isPublicAdmin(pathname)) return NextResponse.next();
  if (isProtectedApi && isPublicApi(pathname)) return NextResponse.next();

  const password = HARDCODED_PASSWORD;
  if (!password) {
    // Fail closed in non-development: without ADMIN_PASSWORD we cannot gate
    // access, so refuse to serve admin/protected routes instead of allowing
    // anonymous access. In development we allow through for ergonomics.
    if (process.env.NODE_ENV === "production") {
      if (isProtectedApi) {
        return NextResponse.json(
          {
            success: false,
            data: null,
            error: {
              code: "admin_not_configured",
              message: "ADMIN_PASSWORD is not set on the server.",
            },
          },
          { status: 503 },
        );
      }
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.search = "?error=not_configured";
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  const provided = req.cookies.get(COOKIE)?.value;
  if (await verifySession(provided, password)) return NextResponse.next();

  const headerAuth = req.headers.get("authorization");
  if (headerAuth === `Bearer ${password}`) return NextResponse.next();

  if (isProtectedApi) {
    return NextResponse.json(
      { success: false, data: null, error: { code: "unauthorized", message: "Unauthorized" } },
      { status: 401 },
    );
  }
  // Admin page → redirect to login, preserving where we were going.
  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/admin/login";
  loginUrl.search = `?next=${encodeURIComponent(pathname + (search || ""))}`;
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/api/workflows/:path*",
    "/api/workflows",
    "/api/content/:path*",
    "/api/templates/:path*",
    "/api/render/:path*",
    "/api/render",
    "/api/social/:path*",
  ],
};
