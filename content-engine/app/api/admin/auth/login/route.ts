import { NextRequest, NextResponse } from "next/server";
import { fail } from "@/lib/response";
import { ADMIN_COOKIE, signSession } from "@/lib/admin-session";
import {
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
} from "@/lib/admin-credentials";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: { username?: string; email?: string; password?: string } = {};
  try {
    body = await req.json();
  } catch {
    return fail("invalid_json", "Body must be JSON", 400);
  }

  const providedUser = (body.username ?? body.email ?? "").trim().toLowerCase();
  const providedPass = body.password ?? "";

  const userOk = providedUser === ADMIN_USERNAME.toLowerCase();
  const passOk = providedPass === ADMIN_PASSWORD;

  if (!userOk || !passOk) {
    return fail("invalid_credentials", "Incorrect username or password", 401);
  }

  const token = await signSession(ADMIN_PASSWORD);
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
