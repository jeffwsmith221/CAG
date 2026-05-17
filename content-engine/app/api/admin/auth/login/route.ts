import { NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/response";
import { ADMIN_COOKIE, signSession } from "@/lib/admin-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: { password?: string } = {};
  try {
    body = await req.json();
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === "production") {
      return fail(
        "admin_not_configured",
        "ADMIN_PASSWORD is not set on the server.",
        503,
      );
    }
    // Dev convenience: no password configured → issue an anonymous session
    // so the UI is usable locally without fiddling with env vars.
    const token = await signSession("");
    const res = NextResponse.json({
      success: true,
      data: { authenticated: true, configured: false },
      error: null,
    });
    res.cookies.set(ADMIN_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  }
  if (typeof body.password !== "string" || body.password !== password) {
    return fail("invalid_credentials", "Incorrect password", 401);
  }
  const token = await signSession(password);
  const res = NextResponse.json({
    success: true,
    data: { authenticated: true, configured: true },
    error: null,
  });
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
