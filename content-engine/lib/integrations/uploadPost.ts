/**
 * upload-post.com API client.
 *
 * One integration publishes to all ten upload-post networks (TikTok, Instagram,
 * YouTube, LinkedIn, Facebook, X, Threads, Pinterest, Bluesky, Reddit).
 *
 * Auth: the API key lives in the `DAIS01` secret and is sent as
 *   Authorization: Apikey <key>
 *
 * Stub mode: when `DAIS01` is absent the client never hits the network — it
 * returns a deterministic stubbed result so staff can exercise the whole
 * publish/calendar/approval flow offline (matching the engine's existing
 * dev-stub convention). When the key IS present, every failure surfaces as a
 * thrown error — there is no silent fallback to a fake success.
 *
 * Async by design: upload-post processes uploads in the background. We request
 * `async_upload=true`, get back a `request_id`, and the schedule worker polls
 * `getUploadStatus` until the job reaches a terminal state.
 */

import crypto from "crypto";

const BASE_URL = "https://api.upload-post.com/api";

export type UploadJobStatus = "queued" | "processing" | "published" | "failed";

export interface UploadDispatchResult {
  /** True when no DAIS01 key is configured and this is a fake result. */
  stub: boolean;
  /** upload-post request_id (async) — used to poll status. */
  requestId: string | null;
  /** upload-post job_id (scheduled posts) — also pollable. */
  jobId: string | null;
  /** Best-effort terminal/processing status at dispatch time. */
  status: UploadJobStatus;
  /** A post id/url when the API returned one synchronously (rare with async). */
  postId: string | null;
  postUrl: string | null;
  /** Raw response payload for debugging / audit. */
  raw: unknown;
  note?: string;
}

export interface UploadStatusResult {
  stub: boolean;
  status: UploadJobStatus;
  postId: string | null;
  postUrl: string | null;
  error: string | null;
  raw: unknown;
}

export interface BaseUploadParams {
  /** upload-post profile username (the `user` param). */
  user: string;
  /** Target platforms (upload-post platform values). */
  platforms: string[];
  title?: string;
  caption?: string;
  scheduledDate?: string | null; // ISO-8601 future date
  firstComment?: string;
  /** Per-platform extras keyed by upload-post param name. */
  extra?: Record<string, string>;
  /** Optional client-provided request id for idempotency. */
  requestId?: string;
}

export interface VideoUploadParams extends BaseUploadParams {
  /** Absolute, publicly reachable video URL. */
  videoUrl: string;
}

export interface PhotoUploadParams extends BaseUploadParams {
  /** Absolute, publicly reachable image URL(s). */
  photoUrls: string[];
}

export type TextUploadParams = BaseUploadParams;

export function getApiKey(): string | null {
  const v = process.env.DAIS01;
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

export function isUploadPostStubMode(): boolean {
  return getApiKey() === null;
}

function stubResult(seed: string): UploadDispatchResult {
  const requestId =
    "stub_" + crypto.createHash("sha1").update(seed + Date.now()).digest("hex").slice(0, 16);
  return {
    stub: true,
    requestId,
    jobId: null,
    status: "published",
    postId: requestId,
    postUrl: null,
    raw: { stub: true },
    note: "DAIS01 not set — recorded stub upload only.",
  };
}

function authHeaders(key: string): Record<string, string> {
  return { Authorization: `Apikey ${key}` };
}

/**
 * Parse the dispatch response from any of the upload endpoints into our
 * normalized shape. upload-post returns 200 (sync/async accepted) or 202
 * (scheduled, with job_id); failures carry success:false or a non-2xx code.
 */
function parseDispatch(httpStatus: number, body: unknown): UploadDispatchResult {
  const obj = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const requestId =
    typeof obj.request_id === "string" ? obj.request_id : null;
  const jobId = typeof obj.job_id === "string" ? obj.job_id : null;
  // Some responses nest results under `results` per platform; we don't need to
  // unpack them at dispatch — the status poll is authoritative.
  const postId =
    typeof obj.post_id === "string"
      ? obj.post_id
      : typeof obj.id === "string"
        ? obj.id
        : null;
  const postUrl = typeof obj.url === "string" ? obj.url : null;

  let status: UploadJobStatus = "processing";
  if (httpStatus === 202 || jobId) status = "queued";
  else if (requestId) status = "processing";
  else if (postId || postUrl) status = "published";

  return { stub: false, requestId, jobId, status, postId, postUrl, raw: body };
}

async function postForm(
  path: string,
  fields: Record<string, string>,
  arrayFields: Record<string, string[]>,
): Promise<UploadDispatchResult> {
  const key = getApiKey();
  if (!key) {
    return stubResult(path + JSON.stringify(fields));
  }
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null && v !== "") form.append(k, v);
  }
  for (const [k, arr] of Object.entries(arrayFields)) {
    for (const v of arr) form.append(k, v);
  }

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: authHeaders(key),
      body: form,
    });
  } catch (e) {
    throw new Error(`upload-post request to ${path} failed: ${(e as Error).message}`);
  }

  let body: unknown = null;
  const text = await res.text();
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!res.ok) {
    const msg =
      body && typeof body === "object" && "error" in (body as Record<string, unknown>)
        ? String((body as Record<string, unknown>).error)
        : `HTTP ${res.status}`;
    throw new Error(`upload-post ${path} failed: ${msg}`);
  }

  const obj = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (obj.success === false) {
    const msg = typeof obj.error === "string" ? obj.error : "upload rejected";
    throw new Error(`upload-post ${path} rejected: ${msg}`);
  }

  return parseDispatch(res.status, body);
}

function commonFields(p: BaseUploadParams): Record<string, string> {
  const fields: Record<string, string> = { user: p.user };
  if (p.title) fields.title = p.title;
  if (p.caption) fields.caption = p.caption;
  if (p.scheduledDate) fields.scheduled_date = p.scheduledDate;
  if (p.firstComment) fields.first_comment = p.firstComment;
  if (p.requestId) fields.request_id = p.requestId;
  fields.async_upload = "true";
  if (p.extra) Object.assign(fields, p.extra);
  return fields;
}

/** POST /api/upload — video upload (accepts a video URL). */
export function uploadVideo(p: VideoUploadParams): Promise<UploadDispatchResult> {
  return postForm(
    "/upload",
    { ...commonFields(p), video: p.videoUrl },
    { "platform[]": p.platforms },
  );
}

/** POST /api/upload_photos — photo upload (accepts image URLs). */
export function uploadPhotos(p: PhotoUploadParams): Promise<UploadDispatchResult> {
  return postForm(
    "/upload_photos",
    commonFields(p),
    { "platform[]": p.platforms, "photos[]": p.photoUrls },
  );
}

/**
 * POST /api/upload_text — text-only post. Only supported on a subset of
 * networks (x, linkedin, facebook, threads, reddit, bluesky).
 */
export function uploadText(p: TextUploadParams): Promise<UploadDispatchResult> {
  return postForm(
    "/upload_text",
    commonFields(p),
    { "platform[]": p.platforms },
  );
}

/** GET /api/uploadposts/status?request_id=… or ?job_id=… */
export async function getUploadStatus(
  id: { requestId?: string | null; jobId?: string | null },
): Promise<UploadStatusResult> {
  const key = getApiKey();
  if (!key) {
    // Stub: any tracked stub job is considered already published.
    return { stub: true, status: "published", postId: id.requestId ?? id.jobId ?? null, postUrl: null, error: null, raw: { stub: true } };
  }
  const qs = id.requestId
    ? `request_id=${encodeURIComponent(id.requestId)}`
    : id.jobId
      ? `job_id=${encodeURIComponent(id.jobId)}`
      : "";
  if (!qs) throw new Error("getUploadStatus: requestId or jobId required");

  const res = await fetch(`${BASE_URL}/uploadposts/status?${qs}`, {
    headers: authHeaders(key),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new Error(`upload-post status failed: HTTP ${res.status}`);
  }
  return parseStatus(body);
}

function parseStatus(body: unknown): UploadStatusResult {
  const obj = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const rawStatus = String(
    obj.status ?? obj.state ?? (obj.success === true ? "completed" : ""),
  ).toLowerCase();

  let status: UploadJobStatus = "processing";
  if (["completed", "success", "succeeded", "published", "done"].includes(rawStatus)) {
    status = "published";
  } else if (["failed", "error", "rejected"].includes(rawStatus)) {
    status = "failed";
  } else if (["queued", "scheduled", "pending"].includes(rawStatus)) {
    status = "queued";
  } else {
    status = "processing";
  }

  // Try to surface a post id/url from the (per-platform) results payload.
  let postId: string | null = typeof obj.post_id === "string" ? obj.post_id : null;
  let postUrl: string | null = typeof obj.url === "string" ? obj.url : null;
  const results = obj.results ?? obj.result;
  if ((!postId || !postUrl) && results && typeof results === "object") {
    for (const v of Object.values(results as Record<string, unknown>)) {
      if (v && typeof v === "object") {
        const r = v as Record<string, unknown>;
        if (!postId && typeof r.post_id === "string") postId = r.post_id;
        if (!postId && typeof r.id === "string") postId = r.id;
        if (!postUrl && typeof r.url === "string") postUrl = r.url;
      }
    }
  }

  const error =
    status === "failed"
      ? String(obj.error ?? obj.message ?? "upload failed")
      : null;

  return { stub: false, status, postId, postUrl, error, raw: body };
}

export interface UploadPostProfile {
  username: string;
  socialAccounts: Record<string, unknown>;
  createdAt?: string;
}

/** GET /api/uploadposts/users — list configured upload-post profiles. */
export async function listProfiles(): Promise<{
  stub: boolean;
  profiles: UploadPostProfile[];
}> {
  const key = getApiKey();
  if (!key) return { stub: true, profiles: [] };
  const res = await fetch(`${BASE_URL}/uploadposts/users`, {
    headers: authHeaders(key),
  });
  if (!res.ok) throw new Error(`upload-post users failed: HTTP ${res.status}`);
  const body = (await res.json()) as Record<string, unknown>;
  const profiles = Array.isArray(body.profiles)
    ? (body.profiles as Record<string, unknown>[]).map((p) => ({
        username: String(p.username ?? ""),
        socialAccounts: (p.social_accounts as Record<string, unknown>) ?? {},
        createdAt: typeof p.created_at === "string" ? p.created_at : undefined,
      }))
    : [];
  return { stub: false, profiles };
}
