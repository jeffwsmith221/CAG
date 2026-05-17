export const ADMIN_COOKIE = "ce_admin";
const VERSION = "v1";

function secretFor(password: string): string {
  return `${password}::cagliari-content-engine`;
}

function toHex(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmac(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return toHex(sig);
}

export async function signSession(password: string): Promise<string> {
  const issuedAt = Date.now().toString(36);
  const payload = `${VERSION}.${issuedAt}`;
  const sig = await hmac(secretFor(password), payload);
  return `${payload}.${sig}`;
}

export async function verifySession(
  token: string | undefined,
  password: string,
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [version, issuedAt, sig] = parts;
  if (version !== VERSION) return false;
  const expected = await hmac(secretFor(password), `${version}.${issuedAt}`);
  return timingSafeEqualHex(expected, sig);
}
