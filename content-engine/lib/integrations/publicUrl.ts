/**
 * Build an absolute, publicly reachable URL for a stored asset path.
 *
 * Generated assets are stored as `/generated/...` (the Next.js public path)
 * and served in production behind the Express reverse proxy at `/ce/*`.
 * upload-post fetches media server-side, so it needs an absolute URL on the
 * public domain — never `localhost` or a relative path.
 *
 * Resolution order for the host:
 *   1. PUBLIC_BASE_URL (explicit override, e.g. the deployed domain)
 *   2. REPLIT_DEV_DOMAIN (the Replit dev/preview domain)
 */
export function publicBaseUrl(): string | null {
  const explicit = process.env.PUBLIC_BASE_URL?.trim();
  if (explicit) return explicit.replace(/\/$/, "");
  const dev = process.env.REPLIT_DEV_DOMAIN?.trim();
  if (dev) return `https://${dev}`;
  return null;
}

/**
 * Turn a stored asset path into an absolute public URL under the `/ce` base
 * path. Returns null when we cannot determine a public host (caller decides
 * whether that's fatal — it is when publishing for real).
 */
export function absoluteAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const base = publicBaseUrl();
  if (!base) return null;
  let p = path.startsWith("/") ? path : `/${path}`;
  if (!p.startsWith("/ce/")) p = `/ce${p}`;
  return `${base}${p}`;
}
