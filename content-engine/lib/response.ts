import { NextResponse } from "next/server";

export type ApiResponse<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } };

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json<ApiResponse<T>>(
    { success: true, data, error: null },
    init,
  );
}

export function fail(
  code: string,
  message: string,
  status = 500,
): NextResponse {
  return NextResponse.json<ApiResponse<never>>(
    { success: false, data: null, error: { code, message } },
    { status },
  );
}
