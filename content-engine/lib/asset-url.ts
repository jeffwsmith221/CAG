// Generated asset paths are stored in the DB as `/generated/...` (the Next.js
// public path). In production the app is served through the Express reverse
// proxy at `/ce/*`, so the browser needs `/ce/generated/...` to actually reach
// the file. This helper normalizes any stored asset path for use in <img>
// or <video> tags from the admin UI.
export function assetUrl(path: string | null | undefined): string {
  if (!path) return "";
  if (/^(https?:)?\/\//i.test(path)) return path;
  if (path.startsWith("/ce/")) return path;
  if (path.startsWith("/")) return `/ce${path}`;
  return `/ce/${path}`;
}
