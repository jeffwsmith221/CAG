/**
 * Single source of truth for social platforms across the Content Engine.
 *
 * Two families:
 *  - UPLOAD_POST_PLATFORMS: published through the upload-post.com API
 *    (one integration covers all ten networks).
 *  - SEPARATE_PLATFORMS: weibo + email, which upload-post does not cover and
 *    which stay on their existing separate/stub path.
 *
 * `video` is an internal pseudo-platform used by the research/copy agents to
 * describe a video-first concept; it is never a publish target.
 *
 * Keep this list authoritative — node schemas, the research agent, the
 * calendar, the publisher registry and the brand-voice constraints all derive
 * from it so a new network only has to be added in one place (plus its
 * brand-voice constraints).
 */

export const UPLOAD_POST_PLATFORMS = [
  "tiktok",
  "instagram",
  "youtube",
  "linkedin",
  "facebook",
  "x",
  "threads",
  "pinterest",
  "bluesky",
  "reddit",
] as const;

export type UploadPostPlatform = (typeof UPLOAD_POST_PLATFORMS)[number];

/** Networks NOT covered by upload-post — handled on the legacy/stub path. */
export const SEPARATE_PLATFORMS = ["weibo", "email"] as const;
export type SeparatePlatform = (typeof SEPARATE_PLATFORMS)[number];

/** Everything a post can actually be published to. */
export const PUBLISHABLE_PLATFORMS = [
  ...UPLOAD_POST_PLATFORMS,
  ...SEPARATE_PLATFORMS,
] as const;
export type PublishablePlatform = (typeof PUBLISHABLE_PLATFORMS)[number];

/** Publishable platforms plus the internal `video` pseudo-platform. */
export const ALL_PLATFORMS = [...PUBLISHABLE_PLATFORMS, "video"] as const;
export type AnyPlatform = (typeof ALL_PLATFORMS)[number];

const UPLOAD_POST_SET: ReadonlySet<string> = new Set(UPLOAD_POST_PLATFORMS);
const SEPARATE_SET: ReadonlySet<string> = new Set(SEPARATE_PLATFORMS);

export function isUploadPostPlatform(p: string): p is UploadPostPlatform {
  return UPLOAD_POST_SET.has(p);
}

export function isSeparatePlatform(p: string): p is SeparatePlatform {
  return SEPARATE_SET.has(p);
}

export function isPublishablePlatform(p: string): p is PublishablePlatform {
  return UPLOAD_POST_SET.has(p) || SEPARATE_SET.has(p);
}

export const PLATFORM_LABELS: Record<AnyPlatform, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  x: "X / Twitter",
  threads: "Threads",
  pinterest: "Pinterest",
  bluesky: "Bluesky",
  reddit: "Reddit",
  weibo: "Weibo",
  email: "Email",
  video: "Video",
};

export const PLATFORM_COLORS: Record<AnyPlatform, string> = {
  instagram: "#E1306C",
  tiktok: "#69C9D0",
  youtube: "#FF0000",
  linkedin: "#0A66C2",
  facebook: "#1877F2",
  x: "#1DA1F2",
  threads: "#9333EA",
  pinterest: "#E60023",
  bluesky: "#0085FF",
  reddit: "#FF4500",
  weibo: "#E6162D",
  email: "#F59E0B",
  video: "#10B981",
};

/**
 * Per-platform publishing requirements upload-post enforces. Used to validate
 * a SocialAccount / planned post before we attempt a publish, and to drive the
 * admin connection form.
 *
 *  - title:        a title/caption is required by the network (YouTube, Reddit).
 *  - externalId:   an extra id is required (Facebook page id, Pinterest board
 *                  id, Reddit subreddit) — stored on SocialAccount.externalId.
 *  - mediaKind:    what the network primarily expects.
 */
export interface PlatformRequirement {
  requiresTitle: boolean;
  externalIdLabel: string | null;
  supportsTextOnly: boolean;
  supportsPhoto: boolean;
  supportsVideo: boolean;
}

export const PLATFORM_REQUIREMENTS: Record<UploadPostPlatform, PlatformRequirement> = {
  tiktok: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: false, supportsPhoto: true, supportsVideo: true },
  instagram: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: false, supportsPhoto: true, supportsVideo: true },
  youtube: { requiresTitle: true, externalIdLabel: null, supportsTextOnly: false, supportsPhoto: false, supportsVideo: true },
  linkedin: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
  facebook: { requiresTitle: false, externalIdLabel: "Facebook Page ID", supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
  x: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
  threads: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
  pinterest: { requiresTitle: false, externalIdLabel: "Pinterest Board ID", supportsTextOnly: false, supportsPhoto: true, supportsVideo: true },
  bluesky: { requiresTitle: false, externalIdLabel: null, supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
  reddit: { requiresTitle: true, externalIdLabel: "Subreddit", supportsTextOnly: true, supportsPhoto: true, supportsVideo: true },
};

/** Option list shape used by workflow node schemas + select inputs. */
export const PLATFORM_OPTIONS: { value: AnyPlatform; label: string }[] =
  (ALL_PLATFORMS as readonly AnyPlatform[])
    .filter((p) => p !== "video")
    .map((p) => ({ value: p, label: PLATFORM_LABELS[p] }));
